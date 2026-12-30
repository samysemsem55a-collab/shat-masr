import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { Toaster } from 'sonner';
import { toast, TOASTER_ICONS, getToasterOptions } from './utils/appToast';
import { X, Check, RefreshCw, UserPlus, MessageCircle, Sparkles, Download, Swords, DoorOpen, Dices, Volume2, VolumeX, Megaphone, Crown } from 'lucide-react';
import { Header } from './components/Header';
import { BottomNav, NavTab } from './components/BottomNav';
import { SectionErrorBoundary } from './components/ErrorBoundary';
import { useAdaptiveRefreshRate } from './utils/adaptiveRefresh';
import { RoomsView } from './components/RoomsView';
import { RoomActiveView } from './components/RoomActiveView';
import { GamesView, AcceptedExternalChallenge } from './modules/games/GamesView';
import { LudoGamePanel, ActiveLudoRef, PendingLudoStartRequest } from './modules/ludo/LudoGamePanel';
import { GameChallengeInvite } from './modules/games/types';
import { respondToGameChallenge } from './modules/games/gamesService';
import { useIncomingGameChallenges } from './modules/games/useGamesHooks';
import { LudoInvite, LudoAcceptNotice, LudoMatchState } from './modules/ludo/types';
import {
  respondToLudoInvite,
  createAndSendPendingLudoInvite,
  markLudoAcceptSeen,
  getLudoInviteById,
} from './modules/ludo/ludoService';
import {
  useHostStartedLudoRooms,
  useIncomingLudoInvites,
  useLudoAccepts,
  useWatchedLudoRooms,
} from './modules/ludo/useLudoHooks';
import { PrivateChatView } from './components/PrivateChatView';
import { ProfileView } from './components/ProfileView';
import { LuxuryGiftModal } from './components/LuxuryGiftModal';
import { FullscreenGiftOverlay } from './components/FullscreenGiftOverlay';
import { WalletModal } from './components/WalletModal';
import { VipUpgradeModal } from './components/VipUpgradeModal';
import { NotificationsModal } from './components/NotificationsModal';
import { OnlineUsersModal } from './components/OnlineUsersModal';
import { AllMembersModal } from './components/AllMembersModal';
import { UserProfileModal } from './components/UserProfileModal';
import { AvatarWithFrame } from './components/AvatarWithFrame';
import { LiveFloatingToastCard, LiveFloatingToastItem } from './components/LiveFloatingToastCard';
import { VerifiedBadge } from './utils/verifiedBadge';
import { MusicRadioModal } from './components/MusicRadioModal';
import { FloatingMiniRadioBar } from './components/FloatingMiniRadioBar';
import { FriendRequestsModal } from './components/FriendRequestsModal';
import { AdminControlPanelModal } from './components/AdminControlPanelModal';
import { DailyMissionsModal } from './components/DailyMissionsModal';
import { PrivateRoomPromptModal } from './components/PrivateRoomPromptModal';
import { PhoneAuthModal } from './components/PhoneAuthModal';
import { WelcomeAuthModal } from './components/WelcomeAuthModal';
import { WelcomeScreen } from './components/WelcomeScreen';
import { CallModal } from './components/CallModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { SettingsModal } from './components/SettingsModal';
import { ChatWallpapersModal } from './components/ChatWallpapersModal';
import { ConsentRequestModal } from './components/ConsentRequestModal';
import {
  ConsentRequestPayload,
  respondToConsentRequest,
  subscribeToIncomingConsentRequests,
} from './services/consentService';

import { User, Room, Message, GiftItem, VipTier, SpeakerSeat, FriendRequest, DailyMission, UnreadSenderSummary, ForumPost, StoryItem, Friend } from './types/chat';
import { INITIAL_ROOMS, getOrCreateUser, isUserAdminOrOwner, isUserAdmin, isGuestUser, hasCompletedMandatoryProfile, PRIMARY_OWNER_EMAIL, saveCompactUserToStorage } from './data/seedData';
import {
  readSavedNotificationBgPresetId,
  saveNotificationBgPresetId,
  getNotificationBgPresetById,
} from './data/wallpapers';
import { sounds } from './utils/soundEffects';
import { preloadAppAssets } from './utils/assetCache';
import { applySmoothAppUpdate } from './utils/appUpdater';
import { realtimeSocket } from './services/realtimeSocket';
import { offlineQueue } from './services/offlineQueue';
import { globalRadioPlayer } from './services/radioPlayer';
import {
  initExternalPushNotifications,
  requestPushNotificationPermission,
  triggerExternalBrowserNotification,
} from './services/pushNotifications';
import { 
  auth,
  CLIENT_APP_VERSION,
  subscribeToRoomMessages,
  sendFirestoreMessage, 
  sendDirectMessage,
  subscribeToRoomPresence, 
  subscribeToGlobalPresence,
  syncSelfPresenceProfile,
  subscribeToFriendRequests,
  subscribeToUserProfile,
  syncUserProfileToFirebase,
  awardBadgeToUser,
  sendRoomJoinRequest,
  subscribeToOwnerRoomJoinRequests,
  resolveRoomJoinRequest,
  sendRoomInvitation,
  subscribeToRoomInvitations,
  respondToRoomInvitation,
  logOutUser,
  sendFriendRequest,
  acceptFriendRequestInDB,
  declineFriendRequestInDB,
  setRoomBackgroundTheme,
  setRoomLockState,
  subscribeToAllRoomLocks,
  contributeToSharedRoomMission,
  subscribeToAllRoomLastMessages,
  distributeGiftCoinsAtomic,
  propagateUserIdentityAcrossApp,
  subscribeToAppUpdateNotices,
  subscribeToRemoteAppVersion,
  subscribeToUnreadMessagesCount,
  resetDirectChatUnreadInDB,
  resetAllDirectChatsUnreadInDB,
  acknowledgePrivateMessageDelivered,
  loadUserThemeSettings,
  updatePresenceCurrentRoom,
  markUserPresenceOffline,
  subscribeToAllRoomsOnlineCounts,
  subscribeToRegisteredUsersCount,
  syncCumulativeVisitorsRealtime,
  createDailyBackupSnapshot,
  grantUserXp,
  sendFirestoreCallSignal,
  subscribeToFirestoreCallSignals,
  deleteFirestoreCallSignal,
  getLocalActiveCall,
  subscribeToUserNotifications,
  subscribeToForumNotifications,
  subscribeToStoryNotifications,
  saveCreatedRoomToFirestore,
  closeRoomInDB,
  subscribeToCreatedRooms,
  OFFICIAL_PUBLIC_ROOM_IDS,
  markUserNotificationsRead,
  deleteUserNotification,
  clearAllUserNotifications,
  subscribeToOwnerPendingItems,
  markRoomAsReadInDB,
  subscribeToPublicRoomsUnreadCounts,
  subscribeToForumPosts,
  subscribeToActiveStories,
  subscribeToFriendsList,
  recoverFirebaseNetwork,
  OwnerPendingSummary,
  RealtimeUserNotification,
  RoomInvitation,
  OwnerRoomJoinRequest,
  AppUpdateNotice,
  subscribeToAdminTicker,
  AdminTickerPayload,
  notifyFriendsRoomCreated,
  notifyRoomMessageReply,
  sendUserRealtimeNotification,
  signInWithGoogle,
  restoreAuthenticatedUserProfile,
  updatePresenceCurrentPage,
  subscribeToOwnerBroadcast,
  OwnerBroadcastPayload,
  subscribeToPromotions,
  PromotionRecord,
  subscribeToRtdbNewPrivateMessages,
  subscribeToRtdbFriendRequestOutcomes,
} from './services/firebase';
import { isPaidMembershipRole } from './utils/userRanks';
import {
  captureReferralFromUrl,
  checkFreeTrialUsed,
  consumeFreeTrial,
  claimWelcomeBonusOnce,
  claimPendingReferralIfEligible,
  claimDailyLoginStreakReward,
} from './services/freeTrialService';
import { isUserTrulyOnline, getServerNowMs, resolveTimestampMs } from './utils/presenceStatus';
import { decryptChatText, isEncryptedPayload } from './utils/messageCrypto';
import { formatArabicDateTime, getVipDurationInfo } from './utils/dateFormat';

function isNewerVersion(remote: string, local: string): boolean {
  const rParts = remote.split('.').map((n) => parseInt(n, 10) || 0);
  const lParts = local.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(rParts.length, lParts.length);
  for (let i = 0; i < len; i++) {
    const r = rParts[i] || 0;
    const l = lParts[i] || 0;
    if (r > l) return true;
    if (r < l) return false;
  }
  return false;
}

function isUserBannedNow(u?: Partial<User> | null): boolean {
  return Boolean(u?.isBanned || (typeof u?.bannedUntil === 'number' && u.bannedUntil > Date.now()));
}

function areUserListsEqual(a: User[], b: User[], selfId?: string): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const u1 = a[i];
    const u2 = b[i];
    if (
      u1.id !== u2.id ||
      u1.name !== u2.name ||
      u1.avatar !== u2.avatar ||
      u1.status !== u2.status ||
      u1.role !== u2.role ||
      u1.vipBadge !== u2.vipBadge ||
      (u1.frameStyle || '') !== (u2.frameStyle || '') ||
      Boolean(u1.verified) !== Boolean(u2.verified) ||
      (u1.coins || 0) !== (u2.coins || 0) ||
      (u1.bannedUntil || 0) !== (u2.bannedUntil || 0) ||
      Boolean(u1.isOnline) !== Boolean(u2.isOnline) ||
      Boolean(u1.isBanned) !== Boolean(u2.isBanned) ||
      Boolean(u1.isMuted) !== Boolean(u2.isMuted) ||
      (u1.id !== selfId && Math.abs((Number(u1.lastSeen) || 0) - (Number(u2.lastSeen) || 0)) >= 15000)
    ) {
      return false;
    }
  }
  return true;
}

const IGNORED_PROFILE_DIFF_KEYS = new Set(['updatedAt', 'lastSeen', 'joinedAt']);

function hasUserVisibleChange(prev: User, patch: Partial<User>): boolean {
  for (const [key, val] of Object.entries(patch)) {
    if (IGNORED_PROFILE_DIFF_KEYS.has(key) || val === undefined) continue;
    const prevVal = (prev as any)[key];
    if (Array.isArray(val) && Array.isArray(prevVal)) {
      if (val.length !== prevVal.length || val.some((v, idx) => v !== prevVal[idx])) {
        return true;
      }
    } else if (prevVal !== val) {
      return true;
    }
  }
  return false;
}

const isMatchingRoomMessage = (existing: Message, incoming: Message): boolean => {
  if (existing.id === incoming.id) return true;
  if (existing.tempId && incoming.tempId && existing.tempId === incoming.tempId) return true;
  if (existing.clientId && incoming.clientId && existing.clientId === incoming.clientId) return true;
  const textA = (existing.content || existing.text || '').trim();
  const textB = (incoming.content || incoming.text || '').trim();
  if (
    existing.senderId === incoming.senderId &&
    textA === textB &&
    textA.length > 0 &&
    Math.abs((existing.timestamp || 0) - (incoming.timestamp || 0)) < 4000
  ) {
    return true;
  }
  return false;
};

function mergeRoomMessageList(prev: Message[], incomingList: Message[]): Message[] {
  const merged = [...prev];
  for (const incoming of incomingList) {
    const idx = merged.findIndex(e => isMatchingRoomMessage(e, incoming));
    if (idx === -1) {
      merged.push(incoming);
    } else {
      const existing = merged[idx];
      merged[idx] = {
        ...existing,
        ...incoming,
        status: incoming.status === 'read' || existing.status === 'read' ? 'read' : (incoming.status || existing.status),
        reactions: incoming.reactions ?? existing.reactions,
        userReactions: incoming.userReactions ?? existing.userReactions,
        reactionUsers: incoming.reactionUsers ?? existing.reactionUsers,
      };
    }
  }
  return merged.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
}

export default function App() {
  // 1. Core User State: Guaranteed Unique Per-Device User + Persistent Tab Session ID
  const [currentUser, setCurrentUser] = useState<User>(() => {
    const u = getOrCreateUser();
    try {
      let sid = sessionStorage.getItem('shat_masr_session_id');
      if (!sid) {
        sid = 'sess_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
        sessionStorage.setItem('shat_masr_session_id', sid);
      }
      return { ...u, sessionId: u.sessionId || sid };
    } catch {
      return u;
    }
  });

  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('shat_masr_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDarkMode);
    root.classList.toggle('light', !isDarkMode);
    try {
      localStorage.setItem('shat_masr_theme', isDarkMode ? 'dark' : 'light');
    } catch {}
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', isDarkMode ? '#0b1222' : '#4f46e5');
    }
  }, [isDarkMode]);

  const toggleDarkMode = useCallback(() => {
    setIsDarkMode((prev) => {
      const next = !prev;
      toast.success(next ? 'تم تفعيل الوضع الليلي المريح للعين 🌙' : 'تم التبديل إلى الوضع النهاري الفاتح ☀️');
      return next;
    });
  }, []);

  const [targetChatUser, setTargetChatUser] = useState<User | null>(null);
  const [isInsidePrivateChat, setIsInsidePrivateChat] = useState<boolean>(false);
  const [pendingForumJump, setPendingForumJump] = useState<{ postId: string; openSection: 'likes' | 'comments'; seq: number } | null>(null);
  const [pendingStoryJump, setPendingStoryJump] = useState<{ storyId: string; openSection: 'likes' | 'comments'; seq: number } | null>(null);

  // Per-sender unread incoming message tracking (persisted per user + synced live with Firestore)
  const [unreadSendersMap, setUnreadSendersMap] = useState<Record<string, UnreadSenderSummary>>(() => {
    try {
      const saved = localStorage.getItem(`shat_masr_unread_senders_${currentUser.id}`);
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });
  const processedUnreadDmIdsRef = useRef<Set<string>>(new Set());
  const processedBannerDmIdsRef = useRef<Set<string>>(new Set());
  const processedBrowserNotifDmIdsRef = useRef<Set<string>>(new Set());
  const recentlyClearedPeerRef = useRef<Map<string, number>>(new Map());
  const recentlyClearedAllAtRef = useRef<number>(0);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`shat_masr_unread_senders_${currentUser.id}`);
      setUnreadSendersMap(saved ? JSON.parse(saved) : {});
    } catch {
      setUnreadSendersMap({});
    }
  }, [currentUser.id]);

  useEffect(() => {
    try {
      localStorage.setItem(`shat_masr_unread_senders_${currentUser.id}`, JSON.stringify(unreadSendersMap));
    } catch {}
  }, [unreadSendersMap, currentUser.id]);

  const unreadSendersMapRef = useRef<Record<string, UnreadSenderSummary>>(unreadSendersMap);
  unreadSendersMapRef.current = unreadSendersMap;

  const clearUnreadForSender = useCallback((senderId: string) => {
    if (!senderId) return;
    recentlyClearedPeerRef.current.set(senderId, Date.now());
    setUnreadSendersMap((prev) => {
      if (!prev[senderId]) return prev;
      const next = { ...prev };
      delete next[senderId];
      return next;
    });
    resetDirectChatUnreadInDB(currentUserRef.current.id, senderId).catch(() => {});
  }, []);

  const clearAllUnreadMessages = useCallback(() => {
    recentlyClearedAllAtRef.current = Date.now();
    const myId = currentUserRef.current.id;
    const knownChatIds = Object.keys(unreadSendersMapRef.current).map((peerId) =>
      [myId, peerId].sort().join('_')
    );
    setUnreadSendersMap({});
    resetAllDirectChatsUnreadInDB(myId, knownChatIds).catch(() => {});
  }, []);

  const unreadMessagesBySender = useMemo(
    () =>
      Object.values(unreadSendersMap)
        .filter((item) => item.count > 0)
        .sort((a, b) => b.lastTimestamp - a.lastTimestamp),
    [unreadSendersMap]
  );

  const totalUnreadMessagesCount = useMemo(
    () => unreadMessagesBySender.reduce((sum, item) => sum + item.count, 0),
    [unreadMessagesBySender]
  );
  const totalUnreadMessagesCountRef = useRef<number>(0);
  totalUnreadMessagesCountRef.current = totalUnreadMessagesCount;

  const unreadCountsBySenderId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of unreadMessagesBySender) {
      counts[item.senderId] = item.count;
    }
    return counts;
  }, [unreadMessagesBySender]);

  const showAppNotice = (text: string, tone: 'info' | 'warn' | 'error' = 'info') => {
    if (tone === 'error') {
      toast.error(text);
    } else if (tone === 'warn') {
      toast.warning(text);
    } else {
      toast.info(text);
    }
  };

  // Guaranteed Unique Device Identifier for Cumulative Visitor Counting (persisted in localStorage + cookie)
  const [deviceId] = useState<string>(() => {
    try {
      const cookieMatch =
        typeof document !== 'undefined'
          ? document.cookie.match(/(?:^|;\s*)shat_masr_device_id=([^;]+)/)
          : null;
      const fromCookie = cookieMatch ? decodeURIComponent(cookieMatch[1]) : '';
      let id = localStorage.getItem('shat_masr_device_id') || fromCookie;
      if (!id) {
        id = 'dev_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
      }
      localStorage.setItem('shat_masr_device_id', id);
      if (typeof document !== 'undefined') {
        document.cookie = `shat_masr_device_id=${encodeURIComponent(id)}; max-age=315360000; path=/; SameSite=Lax`;
      }
      return id;
    } catch {
      return 'dev_' + Date.now();
    }
  });

  // Shared visitor total starts neutral and is populated only by the
  // server-confirmed Firestore counter, never by a device-local cached value.
  const [cumulativeVisitorsCount, setCumulativeVisitorsCount] = useState<number>(0);

  // Every first-time app visitor is counted once, including paid members and staff.
  // The stable device token and RTDB transaction prevent repeat counts on later visits.
  useEffect(() => {
    const countThisDevice = true;
    return syncCumulativeVisitorsRealtime(
      deviceId,
      countThisDevice,
      0,
      (count) => {
        setCumulativeVisitorsCount(Math.max(0, Math.floor(Number(count) || 0)));
      }
    );
  }, [deviceId, currentUser.role]);

  const [rooms, setRooms] = useState<Room[]>(() => {
    const hydrateRoomBg = (list: Room[]) =>
      list.map(r => {
        let next = r;
        try {
          const cachedBg = localStorage.getItem(`room_bg_theme_${r.id}`);
          if (cachedBg && cachedBg !== 'default') {
            next = { ...next, backgroundTheme: cachedBg };
          }
          if (localStorage.getItem(`room_lock_${r.id}`) === 'true') {
            next = { ...next, isLocked: true };
          }
        } catch {}
        return next;
      });

    try {
      const saved = localStorage.getItem('arab_chat_rooms');
      if (saved) {
        const parsed: Room[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const defaultMap = new Map(INITIAL_ROOMS.map((r) => [r.id, r]));
          const nonPrivate = parsed.filter((r) => r && r.id && r.id !== 'room_egypt2' && !r.isPrivate && !r.isClosed);
          for (const def of INITIAL_ROOMS) {
            if (!nonPrivate.some((r) => r.id === def.id)) {
              nonPrivate.unshift(def);
            }
          }
          const merged = nonPrivate.map((r) =>
            defaultMap.has(r.id) ? { ...defaultMap.get(r.id)!, ...r } : r
          );
          return hydrateRoomBg(merged);
        }
      }
    } catch {}
    return hydrateRoomBg(INITIAL_ROOMS);
  });

  // Real-time messages for active room from Firestore (100 initial + pure onSnapshot upward pagination)
  const [activeRoomMessages, setActiveRoomMessages] = useState<Message[]>([]);
  const [roomMsgLimit, setRoomMsgLimit] = useState<number>(100);
  const [hasMoreRoomMessages, setHasMoreRoomMessages] = useState<boolean>(false);
  const [isLoadingOlderRoomMsgs, setIsLoadingOlderRoomMsgs] = useState<boolean>(false);
  const noMoreOlderRoomMsgsRef = useRef<boolean>(false);
  const prevRoomIdForLimitRef = useRef<string | null>(null);
  const pendingRoomOlderResolveRef = useRef<((added: number) => void) | null>(null);
  const prevRoomMsgCountBeforeExpandRef = useRef<number>(0);
  const activeRoomMessagesRef = useRef<Message[]>([]);
  useEffect(() => {
    activeRoomMessagesRef.current = activeRoomMessages;
  }, [activeRoomMessages]);
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);
  const [currentTab, setCurrentTab] = useState<NavTab>('home');
  const [publicRoomUnreadCounts, setPublicRoomUnreadCounts] = useState<Record<string, number>>({});
  const lastMarkedRoomReadKeyRef = useRef<string>('');
  const [reconcileEpoch, setReconcileEpoch] = useState<number>(0);

  // Real-time Presence
  const [roomActiveUsers, setRoomActiveUsers] = useState<User[]>([]);
  const [roomActiveCount, setRoomActiveCount] = useState<number>(0);
  const [globalOnlineUsers, setGlobalOnlineUsers] = useState<User[]>(() => {
    const now = Date.now();
    const map = new Map<string, User>();
    map.set(currentUser.id, { ...currentUser, isOnline: currentUser.status !== 'offline', lastSeen: now });
    try {
      const saved = localStorage.getItem('arab_chat_global_presence');
      if (saved) {
        const parsed = JSON.parse(saved);
        const items: User[] = Array.isArray(parsed) ? parsed : Object.values(parsed || {});
        items.forEach((u) => {
          if (u && u.id && u.id !== currentUser.id && isUserTrulyOnline(u, now)) {
            map.set(u.id, u);
          }
        });
      }
    } catch {}
    return Array.from(map.values());
  });
  const [presenceClock, setPresenceClock] = useState<number>(() => getServerNowMs());
  useEffect(() => {
    const id = setInterval(() => setPresenceClock(getServerNowMs()), 20000);
    return () => clearInterval(id);
  }, []);
  // Populate the shared registered-member count only from the live Firebase directory.
  const [registeredUsersCount, setRegisteredUsersCount] = useState<number>(0);
  const [paidRegisteredUsers, setPaidRegisteredUsers] = useState<User[]>([]);
  const [allRegisteredUsers, setAllRegisteredUsers] = useState<User[]>([]);
  const [hasLoadedUsersDirectory, setHasLoadedUsersDirectory] = useState<boolean>(false);

  const prevTrulyOnlineRef = useRef<User[]>([]);
  const trulyOnlineUsers = useMemo(() => {
    const now = getServerNowMs();
    const filtered = globalOnlineUsers.filter((u) => {
      if (!u || !u.id) return false;
      if (u.id === currentUser.id) return currentUser.status !== 'offline';
      return isUserTrulyOnline(u, now);
    });
    if (areUserListsEqual(prevTrulyOnlineRef.current, filtered, currentUser.id)) {
      return prevTrulyOnlineRef.current;
    }
    prevTrulyOnlineRef.current = filtered;
    return filtered;
  }, [globalOnlineUsers, currentUser.id, currentUser.status, presenceClock]);

  const authoritativeRegisteredCount = useMemo(
    () => Math.max(0, registeredUsersCount),
    [registeredUsersCount]
  );

  // Friend Requests State
  const [pendingFriendRequests, setPendingFriendRequests] = useState<FriendRequest[]>([]);
  const [seenFriendRequestIds, setSeenFriendRequestIds] = useState<Set<string>>(() => new Set());
  const [isFriendRequestsOpen, setIsFriendRequestsOpen] = useState(false);
  const isFriendRequestsOpenRef = useRef(isFriendRequestsOpen);
  isFriendRequestsOpenRef.current = isFriendRequestsOpen;
  const processedBrowserNotifFreqIdsRef = useRef<Set<string>>(new Set());
  const seenFriendAcceptKeysRef = useRef<Set<string>>(new Set());

  const unreadFriendRequestsCount = useMemo(
    () => pendingFriendRequests.length,
    [pendingFriendRequests.length]
  );

  // Real-time Top Floating Banners (Global Join, DM Notice, Friend Request, Room Invites, Owner Join Requests, Game Challenges, App Update)
  const [globalJoinBanner, setGlobalJoinBanner] = useState<{ id: string; name: string; avatar?: string } | null>(null);
  const [isGlobalJoinMenuOpen, setIsGlobalJoinMenuOpen] = useState(false);
  const globalJoinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  type DmBannerItem = {
    id: string;
    senderId: string;
    senderName: string;
    senderAvatar: string;
    preview: string;
    timestamp: number;
  };
  const [dmBannerList, setDmBannerList] = useState<DmBannerItem[]>([]);
  const dmBannerTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const [notifSoundMuted, setNotifSoundMutedState] = useState<boolean>(() => sounds.isNotifSoundMuted());

  const dismissDmBanner = useCallback((bannerId?: string, senderId?: string) => {
    setDmBannerList((prev) =>
      prev.filter((item) => !((bannerId && item.id === bannerId) || (senderId && item.senderId === senderId)))
    );
  }, []);

  const pushDmBanner = useCallback((item: Omit<DmBannerItem, 'timestamp'>) => {
    const entry: DmBannerItem = { ...item, timestamp: Date.now() };
    setDmBannerList((prev) => {
      const withoutDup = prev.filter((x) => x.id !== entry.id && x.senderId !== entry.senderId);
      return [entry, ...withoutDup].slice(0, 4);
    });
  }, []);

  const [friendReqBanner, setFriendReqBanner] = useState<FriendRequest | null>(null);
  const friendReqBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenFriendBannerIdsRef = useRef<Set<string>>(new Set());

  const [bellNotifBanner, setBellNotifBanner] = useState<RealtimeUserNotification | null>(null);
  const bellNotifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  type LiveAlertBannerItem = {
    id: string;
    senderId: string;
    senderName: string;
    senderAvatar: string;
    preview: string;
    typeBadge: string;
    primaryLabel: string;
    onPrimary: () => void;
    createdAt: number;
  };
  const [liveAlertBanners, setLiveAlertBanners] = useState<LiveAlertBannerItem[]>([]);
  const liveAlertTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissLiveAlertBanner = useCallback((bannerId: string) => {
    setLiveAlertBanners((prev) => prev.filter((item) => item.id !== bannerId));
  }, []);

  const pushLiveAlertBanner = useCallback((item: Omit<LiveAlertBannerItem, 'createdAt'>) => {
    const entry: LiveAlertBannerItem = { ...item, createdAt: Date.now() };
    setLiveAlertBanners((prev) => {
      const withoutDup = prev.filter(
        (x) =>
          x.id !== entry.id &&
          !(
            x.senderId === entry.senderId &&
            x.typeBadge === entry.typeBadge &&
            x.preview === entry.preview &&
            Math.abs(entry.createdAt - x.createdAt) < 15000
          )
      );
      return [entry, ...withoutDup].slice(0, 4);
    });
  }, []);

  const [incomingRoomInvite, setIncomingRoomInvite] = useState<RoomInvitation | null>(null);
  const dismissedRoomInviteIdsRef = useRef<Set<string>>(new Set());

  const [ownerRoomJoinRequest, setOwnerRoomJoinRequest] = useState<OwnerRoomJoinRequest | null>(null);
  const dismissedOwnerJoinReqIdsRef = useRef<Set<string>>(new Set());

  const [incomingGameChallenge, setIncomingGameChallenge] = useState<GameChallengeInvite | null>(null);
  const dismissedGameChallengeIdsRef = useRef<Set<string>>(new Set());
  const [acceptedGameChallenge, setAcceptedGameChallenge] = useState<AcceptedExternalChallenge | null>(null);

  const [incomingLudoInvite, setIncomingLudoInvite] = useState<LudoInvite | null>(null);
  const incomingLudoInviteRef = useRef<LudoInvite | null>(null);
  incomingLudoInviteRef.current = incomingLudoInvite;
  const dismissedLudoInviteIdsRef = useRef<Set<string>>(new Set());
  const notifiedLudoInviteIdsRef = useRef<Set<string>>(new Set());
  const seenLudoAcceptIdsRef = useRef<Set<string>>(new Set());
  const [acceptedLudoMatchRef, setAcceptedLudoMatchRef] = useState<ActiveLudoRef | null>(null);
  const [watchedLudoRoomRefs, setWatchedLudoRoomRefs] = useState<ActiveLudoRef[]>([]);
  const [quickLudoInviteUser, setQuickLudoInviteUser] = useState<User | null>(null);
  const [pendingLudoStartRequest, setPendingLudoStartRequest] = useState<PendingLudoStartRequest | null>(null);
  const [isLudoFullWindowOpen, setIsLudoFullWindowOpen] = useState(false);
  const handledDeepLinkLudoRef = useRef<string>('');

  const registerWatchedLudoRoom = useCallback((hostId: string, matchId: string) => {
    if (!matchId) return;
    setWatchedLudoRoomRefs((prev) => {
      if (prev.some((r) => r.matchId === matchId)) return prev;
      return [...prev, { hostId: hostId || '', matchId }];
    });
  }, []);

  const adaptiveDisplay = useAdaptiveRefreshRate();
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--app-motion-ms', `${adaptiveDisplay.transitionMs}ms`);
    root.setAttribute('data-refresh-hz', String(adaptiveDisplay.hz));
  }, [adaptiveDisplay.hz, adaptiveDisplay.transitionMs]);

  useEffect(() => {
    return () => {
      if (bellNotifTimerRef.current) clearTimeout(bellNotifTimerRef.current);
      dmBannerTimersRef.current.forEach((t) => clearTimeout(t));
      dmBannerTimersRef.current.clear();
      liveAlertTimersRef.current.forEach((t) => clearTimeout(t));
      liveAlertTimersRef.current.clear();
    };
  }, []);

  const [appUpdateNotice, setAppUpdateNotice] = useState<AppUpdateNotice | null>(null);
  const [remoteVersionInfo, setRemoteVersionInfo] = useState<{ version: string; forceUpdate: boolean; notificationsEnabled: boolean; message?: string } | null>(null);
  const [isRemoteBannerDismissed, setIsRemoteBannerDismissed] = useState(false);
  const [activeAdminTicker, setActiveAdminTicker] = useState<AdminTickerPayload | null>(null);
  const [dismissedTickerId, setDismissedTickerId] = useState<string | null>(null);
  const [activeOwnerBroadcast, setActiveOwnerBroadcast] = useState<OwnerBroadcastPayload | null>(null);
  const [dismissedBroadcastId, setDismissedBroadcastId] = useState<string | null>(null);
  const seenBroadcastIdRef = useRef<string | null>(null);
  const seenTickerIdRef = useRef<string | null>(null);
  const seenPromotionIdsRef = useRef<Set<string>>(new Set());
  const liveFriendsSetRef = useRef<Set<string>>(new Set());
  const processedGlobalGiftKeysRef = useRef<Set<string>>(new Set());
  const [privateChatDraft, setPrivateChatDraft] = useState<string | null>(null);
  const [openSupportRequested, setOpenSupportRequested] = useState(false);

  // Modals State
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [adminInitialTab, setAdminInitialTab] = useState<
    'users' | 'user_reports' | 'payments' | 'bad_words' | 'reports' | 'secret_pms' | 'backups'
  >('users');
  const [ownerPendingSummary, setOwnerPendingSummary] = useState<OwnerPendingSummary>({
    pendingPaymentsCount: 0,
    pendingReportsCount: 0,
    totalPendingCount: 0,
    latestPendingPayment: null,
    latestPendingReport: null,
  });
  const [adminTopBanner, setAdminTopBanner] = useState<{
    id: string;
    tab: 'payments' | 'user_reports';
    title: string;
    subtitle: string;
    count: number;
  } | null>(null);
  const adminTopBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevOwnerPendingRef = useRef<{
    payments: number;
    reports: number;
    latestPayId: string | null;
    latestRepId: string | null;
  }>({ payments: -1, reports: -1, latestPayId: null, latestRepId: null });
  const [isWalletOpen, setIsWalletOpen] = useState(false);
  const [isVipOpen, setIsVipOpen] = useState(false);
  const [isGiftModalOpen, setIsGiftModalOpen] = useState(false);
  const [giftRecipientUser, setGiftRecipientUser] = useState<User | null>(null);
  const [isCreateRoomOpen, setIsCreateRoomOpen] = useState(false);
  const [createRoomType, setCreateRoomType] = useState<'voice' | 'text_only' | 'live_audio'>('text_only');
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [recentlyViewedUnreadIds, setRecentlyViewedUnreadIds] = useState<string[]>([]);
  const [isOnlineUsersOpen, setIsOnlineUsersOpen] = useState(false);
  const [isAllMembersOpen, setIsAllMembersOpen] = useState(false);
  const [isPrivateChatDrawerOpen, setIsPrivateChatDrawerOpen] = useState(false);
  const [isRadioModalOpen, setIsRadioModalOpen] = useState(false);
  const [selectedProfileUser, setSelectedProfileUser] = useState<User | null>(null);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<'general' | 'support'>('general');
  const [isWallpapersModalOpen, setIsWallpapersModalOpen] = useState(false);
  const [incomingConsentRequest, setIncomingConsentRequest] = useState<ConsentRequestPayload | null>(null);
  const [isPhoneAuthOpen, setIsPhoneAuthOpen] = useState(false);
  const isProfileReady = hasCompletedMandatoryProfile(currentUser);
  const [isWelcomeAuthOpen, setIsWelcomeAuthOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'onboarding' | 'exclusive_auth'>('exclusive_auth');
  const [membershipGateModal, setMembershipGateModal] = useState<{
    kind: 'guest_login' | 'buy_vip';
    title: string;
    subtitle: string;
  } | null>(null);
  const [isGateGoogleSigningIn, setIsGateGoogleSigningIn] = useState<boolean>(false);

  // Global Persistent FM Radio & Music Player Playing Indicator (decoupled from tick/buffer churn)
  const [isRadioPlaying, setIsRadioPlaying] = useState<boolean>(() => globalRadioPlayer.getSnapshot().isPlaying);

  // Incoming Call State (WebRTC)
  const [incomingCall, setIncomingCall] = useState<{
    peer: User;
    callType: 'audio' | 'video';
    signal: any;
  } | null>(null);

  useEffect(() => {
    const unsub = globalRadioPlayer.subscribe((snap) => {
      setIsRadioPlaying((prev) => (prev === snap.isPlaying ? prev : snap.isPlaying));
    });
    // Attempt the default live 9090 FM stream once on app launch.
    // If autoplay is blocked by the browser, the player resumes on the first user gesture.
    globalRadioPlayer.tryAutoPlayFM();
    return unsub;
  }, []);

  // Fullscreen Celebratory Gift Overlay
  const [activeFullscreenGift, setActiveFullscreenGift] = useState<{
    gift: GiftItem;
    senderName: string;
    recipientName: string;
    replayKey: number;
  } | null>(null);

  // Celebratory VIP Activation Modal ("مبروك بقيت VIP [اسم الرتبة]!")
  const [vipCelebrationRankName, setVipCelebrationRankName] = useState<string | null>(null);

  const triggerGiftCelebration = useCallback((gift: GiftItem, senderName: string, recipientName: string) => {
    setActiveFullscreenGift({
      gift,
      senderName,
      recipientName,
      replayKey: Date.now() + Math.random(),
    });
  }, []);

  // Currency & Language
  const [currency, setCurrency] = useState<'EGP' | 'USD' | 'SAR' | 'AED'>('EGP');
  const [language, setLanguage] = useState<'ar' | 'en' | 'fr'>('ar');

  // Private Room Access State (Requirement 7)
  const [isPrivatePromptOpen, setIsPrivatePromptOpen] = useState(false);
  const [privatePromptRoom, setPrivatePromptRoom] = useState<Room | null>(null);

  // Anti-duplicate message tracking (Requirement 3)
  const isSendingMessageRef = useRef<boolean>(false);
  const lastMessagePayloadRef = useRef<{ content: string; time: number }>({ content: '', time: 0 });

  // Daily Missions State
  const [isDailyMissionsOpen, setIsDailyMissionsOpen] = useState(false);
  const [dailyMissions, setDailyMissions] = useState<DailyMission[]>(() => {
    const saved = localStorage.getItem('arab_chat_daily_missions');
    if (saved) {
      try { return JSON.parse(saved); } catch {}
    }
    return [
      {
        id: 'send_5_messages',
        title: 'إرسال 5 رسائل في الشات',
        description: 'شارك وتفاعل بالرسائل في أي غرفة أو مجلس',
        icon: '💬',
        rewardCoins: 50,
        currentProgress: 0,
        targetProgress: 5,
        isCompleted: false,
        isClaimed: false
      },
      {
        id: 'join_voice_room',
        title: 'دخول مجلس صوتي والتفاعل',
        description: 'ادخل أي غرفة صوتية واستمع للمتحدثين أو شارك بالحديث',
        icon: '🎙️',
        rewardCoins: 75,
        currentProgress: 0,
        targetProgress: 1,
        isCompleted: false,
        isClaimed: false
      },
      {
        id: 'send_gift',
        title: 'إرسال هدية مميزة',
        description: 'أرسل هدية لأحد المتحدثين أو مضيف المجلس لإشعال الأجواء',
        icon: '🎁',
        rewardCoins: 100,
        currentProgress: 0,
        targetProgress: 1,
        isCompleted: false,
        isClaimed: false
      },
      {
        id: 'update_profile',
        title: 'تحديث الصورة والملف الشخصي',
        description: 'قم بتغيير صورتك الرمزية أو تحديث النبذة التعريفية',
        icon: '✨',
        rewardCoins: 50,
        currentProgress: 0,
        targetProgress: 1,
        isCompleted: false,
        isClaimed: false
      }
    ];
  });

  // Daily Mission progress updater
  const updateMissionProgress = (missionId: string, incrementValue: number = 1) => {
    setDailyMissions(prev => {
      const updated = prev.map(m => {
        if (m.id === missionId && !m.isCompleted) {
          const nextVal = Math.min(m.targetProgress, m.currentProgress + incrementValue);
          return {
            ...m,
            currentProgress: nextVal,
            isCompleted: nextVal >= m.targetProgress
          };
        }
        return m;
      });
      localStorage.setItem('arab_chat_daily_missions', JSON.stringify(updated));
      return updated;
    });
  };

  const handleClaimMissionReward = (missionId: string) => {
    setDailyMissions(prev => {
      const target = prev.find(m => m.id === missionId);
      if (!target || target.isClaimed || !target.isCompleted) return prev;

      const updated = prev.map(m => m.id === missionId ? { ...m, isClaimed: true } : m);
      localStorage.setItem('arab_chat_daily_missions', JSON.stringify(updated));

      const newCoins = currentUser.coins + target.rewardCoins;
      const updatedUser = { ...currentUser, coins: newCoins };
      setCurrentUser(updatedUser);
      syncUserProfileToFirebase(updatedUser).catch((error) => console.warn('Profile sync failed:', error));
      toast.coins(`تم استلام مكافأة المهمة (+${target.rewardCoins} كوينز) 🪙`);

      return updated;
    });
  };

  const roomsRef = useRef<Room[]>(rooms);
  roomsRef.current = rooms;

  const allRegisteredUsersRef = useRef<User[]>(allRegisteredUsers);
  allRegisteredUsersRef.current = allRegisteredUsers;

  const resolveRoomOwnerId = useCallback((room?: Room | null): string => {
    if (!room) return '';
    if (room.ownerId) return room.ownerId;
    if (room.hostId) return room.hostId;
    const ownerUser =
      allRegisteredUsersRef.current.find(
        (u) => u.email?.toLowerCase() === PRIMARY_OWNER_EMAIL.toLowerCase() || u.role === 'owner'
      ) ||
      globalOnlineUsersRef.current.find(
        (u) => u.email?.toLowerCase() === PRIMARY_OWNER_EMAIL.toLowerCase() || u.role === 'owner'
      );
    return ownerUser?.id || '';
  }, []);

  const handleRequestJoinPrivateRoom = async (roomId: string): Promise<boolean> => {
    const target = roomsRef.current.find((r) => r.id === roomId);
    const ownerId = resolveRoomOwnerId(target);
    await sendRoomJoinRequest(roomId, currentUserRef.current, {
      roomTitle: target?.title,
      ownerId,
    });
    return true;
  };

  const handleRequestJoinRoomFromCard = useCallback(
    async (room: Room) => {
      const me = currentUserRef.current;
      const ownerId = resolveRoomOwnerId(room);
      if (ownerId && ownerId === me.id) {
        handleSelectRoom(room);
        return;
      }
      await sendRoomJoinRequest(room.id, me, {
        roomTitle: room.title,
        ownerId,
      });
      toast.success(`تم إرسال طلب الانضمام إلى مالك غرفة "${room.title}" 📩`);
    },
    [resolveRoomOwnerId]
  );

  const currentUserRef = useRef<User>(currentUser);
  currentUserRef.current = currentUser;

  const globalOnlineUsersRef = useRef<User[]>(globalOnlineUsers);
  globalOnlineUsersRef.current = globalOnlineUsers;

  const activeRoomRef = useRef<Room | null>(activeRoom);
  activeRoomRef.current = activeRoom;

  const applyUserPatchGlobally = useCallback((targetUserId: string, patch: Partial<User>) => {
    if (!targetUserId || !patch) return;
    if (targetUserId === currentUserRef.current.id) {
      setCurrentUser((prev) => (hasUserVisibleChange(prev, patch) ? { ...prev, ...patch } : prev));
    }
    setGlobalOnlineUsers((prev) => {
      let changed = false;
      const next = prev.map((u) => {
        if (u.id === targetUserId && hasUserVisibleChange(u, patch)) {
          changed = true;
          return { ...u, ...patch };
        }
        return u;
      });
      return changed ? next : prev;
    });
    setAllRegisteredUsers((prev) => {
      let found = false;
      let changed = false;
      const next = prev.map((u) => {
        if (u.id === targetUserId) {
          found = true;
          if (hasUserVisibleChange(u, patch)) {
            changed = true;
            return { ...u, ...patch };
          }
        }
        return u;
      });
      return found && changed ? next : prev;
    });
    if (patch.role !== undefined || patch.vipBadge !== undefined || patch.rank !== undefined || patch.nameColor !== undefined || patch.frameStyle !== undefined) {
      setPaidRegisteredUsers((prev) => {
        const idx = prev.findIndex((u) => u.id === targetUserId);
        const baseUser =
          (idx >= 0 ? prev[idx] : undefined) ||
          allRegisteredUsersRef.current.find((u) => u.id === targetUserId) ||
          globalOnlineUsersRef.current.find((u) => u.id === targetUserId);
        if (!baseUser) return prev;
        const merged = { ...baseUser, ...patch };
        const isPaid = isPaidMembershipRole(merged.role);
        if (isPaid) {
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = merged;
            return copy;
          }
          return [merged, ...prev];
        }
        if (idx >= 0) {
          return prev.filter((u) => u.id !== targetUserId);
        }
        return prev;
      });
    }
    setSelectedProfileUser((prev) =>
      prev && prev.id === targetUserId ? { ...prev, ...patch } : prev
    );
  }, []);

  // Dynamic Visual Viewport height sync (--app-height) + document scroll lock to eliminate mobile keyboard white gaps
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncViewportHeight = () => {
      const vh = window.visualViewport?.height || window.innerHeight;
      if (vh > 0) {
        document.documentElement.style.setProperty('--app-height', `${Math.round(vh)}px`);
      }
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
    };
    syncViewportHeight();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewportHeight);
    vv?.addEventListener('scroll', syncViewportHeight);
    window.addEventListener('resize', syncViewportHeight);
    window.addEventListener('orientationchange', syncViewportHeight);
    return () => {
      vv?.removeEventListener('resize', syncViewportHeight);
      vv?.removeEventListener('scroll', syncViewportHeight);
      window.removeEventListener('resize', syncViewportHeight);
      window.removeEventListener('orientationchange', syncViewportHeight);
    };
  }, []);

  const loggingOutRef = useRef<boolean>(false);

  // Provide Firebase ID tokens to the realtime transport; the server verifies every token.
  useEffect(() => {
    realtimeSocket.setTokenProvider(async (forceRefresh = false) => {
      const firebaseUser = auth?.currentUser;
      if (!firebaseUser) return null;
      return firebaseUser.getIdToken(Boolean(forceRefresh));
    });
  }, []);

  // Instant Auto-Login & Stable Owner/Registered Session Restore via Firebase Auth + RTDB
  useEffect(() => {
    if (!auth) return;
    let active = true;
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (!active || loggingOutRef.current) return;
      if (!fbUser || fbUser.isAnonymous) return;
      const hasSocialOrVerifiedProvider = Boolean(
        fbUser.email ||
        fbUser.phoneNumber ||
        fbUser.providerData?.some((p) => p && p.providerId !== 'anonymous')
      );
      if (!hasSocialOrVerifiedProvider) return;
      try {
        const restored = await restoreAuthenticatedUserProfile(fbUser, currentUserRef.current);
        if (!active || loggingOutRef.current) return;
        try {
          localStorage.setItem('shat_masr_has_entered', 'true');
          localStorage.setItem('arab_chat_userId', restored.id);
        } catch {}
        saveCompactUserToStorage(restored);
        const prevUser = currentUserRef.current;
        const uidChanged = prevUser.id !== restored.id;
        setCurrentUser((prev) => {
          if (
            prev.id === restored.id &&
            !hasUserVisibleChange(prev, restored)
          ) {
            return prev;
          }
          return { ...prev, ...restored };
        });
        if (uidChanged || !realtimeSocket.isConnected()) {
          realtimeSocket.connect(restored);
        }
        syncUserProfileToFirebase(restored).catch(() => {});
      } catch {}
    });
    return () => {
      active = false;
      unsubAuth();
    };
  }, []);

  // Persist User Changes & Sync to Firebase only after mandatory onboarding completes
  useEffect(() => {
    if (hasCompletedMandatoryProfile(currentUser)) {
      saveCompactUserToStorage(currentUser);
      if (isProfileReady) {
        syncSelfPresenceProfile(currentUser);
      }
    }
  }, [currentUser, isProfileReady]);

  // Subscribe to real-time User Profile updates from Firestore (silent equality check + instant ban & VIP expiry enforcement)
  useEffect(() => {
    if (!isProfileReady) return;
    const unsub = subscribeToUserProfile(currentUser.id, (profileUpdate) => {
      const prevUser = currentUserRef.current;
      const wasBanned = isUserBannedNow(prevUser);
      const wasMuted = Boolean(prevUser.isMuted);
      const prevKickedAt = Number(prevUser.kickedAt || 0);
      const nextKickedAt = Number(profileUpdate.kickedAt || 0);
      const mergedCheck = { ...prevUser, ...profileUpdate };
      const nowBanned = isUserBannedNow(mergedCheck);
      if (!wasBanned && nowBanned) {
        if (activeRoomRef.current) {
          setActiveRoom(null);
        }
        sounds.playAdminNotice();
        toast.error('تم حظر حسابك بواسطة الإدارة ولا يمكنك دخول الغرف أو الإرسال 🚫');
      }
      if (nextKickedAt > prevKickedAt && nextKickedAt > 0) {
        if (activeRoomRef.current) {
          setActiveRoom(null);
        }
        sounds.playAdminNotice();
        toast.error(
          profileUpdate.kickReason
            ? `تم طردك من الغرفة (${profileUpdate.kickReason}) 🚪`
            : 'تم طردك من الغرفة بواسطة الإدارة 🚪'
        );
      }
      if (!wasMuted && Boolean(mergedCheck.isMuted) && !nowBanned) {
        sounds.playAdminNotice();
        toast.warning('تم كتم حسابك بواسطة الإدارة — يمكنك القراءة والاستماع فقط 🔇');
      }
      if (
        prevUser.role &&
        mergedCheck.role &&
        prevUser.role !== mergedCheck.role &&
        ['admin', 'owner', 'vip_bronze', 'vip_silver', 'vip_gold', 'vip_diamond'].includes(String(mergedCheck.role))
      ) {
        if (mergedCheck.role === 'admin' || mergedCheck.role === 'owner' || !mergedCheck.vipStartedAt) {
          sounds.playPromotion();
          const rankLabel = mergedCheck.rank || mergedCheck.vipBadge || (mergedCheck.role === 'admin' ? 'مشرف عام 🛡️' : 'VIP');
          toast.success(`مبروك! تمت ترقية حسابك إلى ${rankLabel} 🎉`);
        }
      }
      const vipInfo = getVipDurationInfo(mergedCheck);
      const isPaidVipRole = ['vip_bronze', 'vip_silver', 'vip_gold', 'vip_diamond'].includes(
        String(mergedCheck.role || '')
      );
      if (isPaidVipRole && !vipInfo.isExpired && mergedCheck.vipStartedAt) {
        const ackKey = `vip_celebrated_${mergedCheck.id}_${mergedCheck.vipStartedAt}`;
        try {
          if (localStorage.getItem(ackKey) !== 'true') {
            localStorage.setItem(ackKey, 'true');
            const labelMap: Record<string, string> = {
              vip_bronze: 'برونزي',
              vip_silver: 'فضي',
              vip_gold: 'ذهبي',
              vip_diamond: 'ماسي',
            };
            const rName = labelMap[String(mergedCheck.role)] || 'VIP';
            setVipCelebrationRankName(rName);
            sounds.playPromotion();
            confetti({
              particleCount: 80,
              spread: 95,
              origin: { y: 0.6 },
              zIndex: 9999,
            });
          }
        } catch {}
      }
      // 3-day expiry reminder
      if (isPaidVipRole && !vipInfo.isExpired && vipInfo.expiresAt && vipInfo.remainingDays <= 3) {
        const dayKey = new Date().toISOString().split('T')[0];
        const warnKey = `vip_expiry_warn_${mergedCheck.id}_${dayKey}`;
        try {
          if (localStorage.getItem(warnKey) !== 'true') {
            localStorage.setItem(warnKey, 'true');
            toast.warning('رتبتك هتخلص بعد 3 أيام، جدد عشان مميزاتك متروحش ⏳');
          }
        } catch {}
      }
      // On expiry, revert back to زائر (guest) while keeping coins intact
      const normalizedUpdate: Partial<User> = vipInfo.isExpired
        ? {
            ...profileUpdate,
            role: 'guest',
            vipBadge: '',
            vipStartedAt: undefined,
            vipExpiresAt: undefined,
            vipDurationDays: undefined,
          }
        : profileUpdate;
      if (vipInfo.isExpired && currentUserRef.current.role !== 'guest') {
        syncUserProfileToFirebase({
          ...mergedCheck,
          role: 'guest',
          vipBadge: '',
          vipStartedAt: undefined,
          vipExpiresAt: undefined,
          vipDurationDays: undefined,
        }).catch(() => {});
        toast.info('انتهت مدة اشتراك VIP وعادت رتبتك إلى زائر مع الحفاظ على رصيد الكوينز 🪙');
      }
      setCurrentUser(prev => {
        if (!hasUserVisibleChange(prev, normalizedUpdate)) return prev;
        return { ...prev, ...normalizedUpdate };
      });
    });
    return () => unsub();
  }, [currentUser.id, isProfileReady, reconcileEpoch]);

  // Hydrate persisted Theme & Wallpaper settings + preload static assets + remote version check + offline queue handler
  useEffect(() => {
    const unsubRemoteVersion = subscribeToRemoteAppVersion((cfg) => {
      if (cfg && isNewerVersion(cfg.latestVersion, CLIENT_APP_VERSION)) {
        let alreadySeen = false;
        try {
          alreadySeen = localStorage.getItem(`seen_update_for_version_${cfg.latestVersion}`) === 'true';
        } catch {}
        setIsRemoteBannerDismissed(alreadySeen);
        setRemoteVersionInfo({
          version: cfg.latestVersion,
          forceUpdate: Boolean(cfg.forceUpdate),
          notificationsEnabled: cfg.notificationsEnabled !== false,
          message: cfg.message,
        });
      } else {
        setRemoteVersionInfo(null);
      }
    });

    offlineQueue.setFlushHandler(async (item) => {
      if (item.targetType === 'room' && item.targetId) {
        const syncedMsg: Message = { ...item.message, status: 'read' };
        realtimeSocket.sendMessage(item.targetId, syncedMsg);
        await sendFirestoreMessage(item.targetId, syncedMsg);
        setActiveRoomMessages((prev) =>
          prev.map((m) => (m.id === item.id ? syncedMsg : m))
        );
        return;
      }
      if (item.targetType === 'dm' && item.recipientId) {
        const syncedMsg: Message = { ...item.message, status: 'sent' };
        realtimeSocket.sendDirectMessage(item.targetId, item.recipientId, syncedMsg, item.recipientSessionId);
        await sendDirectMessage(syncedMsg.senderId || currentUserRef.current.id, item.recipientId, syncedMsg);
      }
    });
    offlineQueue.flushAll();

    return () => {
      unsubRemoteVersion();
    };
  }, []);

  const claimedOnboardingUidRef = useRef<string>('');
  useEffect(() => {
    captureReferralFromUrl();
  }, []);

  useEffect(() => {
    if (!isProfileReady || !currentUser?.id || isGuestUser(currentUser)) return;
    if (claimedOnboardingUidRef.current === currentUser.id) return;
    claimedOnboardingUidRef.current = currentUser.id;

    (async () => {
      let workingUser = currentUserRef.current;
      const welcome = await claimWelcomeBonusOnce(workingUser, deviceId).catch(() => null);
      if (welcome?.granted) {
        workingUser = { ...workingUser, coins: welcome.newCoins };
        setCurrentUser(workingUser);
        toast.coins(`🎁 أهلاً بك في شات مصر! حصلت على +${welcome.amount} كوينز ترحيبية`);
      }
      const refRes = await claimPendingReferralIfEligible(workingUser, deviceId).catch(() => null);
      if (refRes?.claimed && refRes.rewardCoins > 0) {
        workingUser = { ...workingUser, coins: (workingUser.coins || 0) + refRes.rewardCoins };
        setCurrentUser(workingUser);
        toast.coins(`🤝 تمت مكافأة الدعوة بنجاح (+${refRes.rewardCoins} كوينز)!`);
      }
      const streak = await claimDailyLoginStreakReward(workingUser).catch(() => null);
      if (streak?.rewarded && streak.updatedUser) {
        setCurrentUser(streak.updatedUser);
        toast.coins(`🔥 دخول يومي متتالي (${streak.streakDays} يوم) — ربحت +${streak.rewardCoins} كوينز!`);
      }
    })();
  }, [isProfileReady, currentUser?.id, deviceId]);

  useEffect(() => {
    if (!isProfileReady || !currentUser.id) return;
    loadUserThemeSettings(currentUser.id).then((savedTheme) => {
      const localWallpaper = (() => {
        try {
          return localStorage.getItem('arab_chat_active_wallpaper') || '';
        } catch {
          return '';
        }
      })();
      if (savedTheme && typeof savedTheme.isDarkMode === 'boolean') {
        setIsDarkMode(savedTheme.isDarkMode);
      }
      if (savedTheme?.notificationBgPreset) {
        saveNotificationBgPresetId(currentUser.id, savedTheme.notificationBgPreset);
      }
      const nextWallpaper = savedTheme?.chatWallpaper || localWallpaper;
      if (nextWallpaper || savedTheme?.notificationBgPreset) {
        setCurrentUser((prev) => {
          const nextPreset = savedTheme?.notificationBgPreset ?? prev.notificationBgPreset;
          const resolvedWallpaper = nextWallpaper || prev.chatWallpaper;
          if (
            prev.chatWallpaper === resolvedWallpaper &&
            prev.notificationBgPreset === nextPreset
          ) {
            return prev;
          }
          return {
            ...prev,
            ...(resolvedWallpaper ? { chatWallpaper: resolvedWallpaper } : {}),
            ...(nextPreset ? { notificationBgPreset: nextPreset } : {}),
          };
        });
      }
    }).catch(() => {});

    if (!currentUser.dataSaverMode) {
      const urls: string[] = [];
      if (currentUser.avatar) urls.push(currentUser.avatar);
      INITIAL_ROOMS.forEach((r) => {
        if (r.coverImage) urls.push(r.coverImage);
        if (r.imageUrl) urls.push(r.imageUrl);
      });
      preloadAppAssets(urls);
    }
  }, [isProfileReady, currentUser.id, currentUser.dataSaverMode]);

  // Update Firebase presence currentRoom & currentPage & subscribe to global Owner broadcasts
  useEffect(() => {
    if (!isProfileReady || !currentUser.id) return;
    updatePresenceCurrentRoom(currentUser.id, activeRoom?.id || null).catch(() => {});
    const pageKey = activeRoom?.id ? `room:${activeRoom.id}` : isLudoFullWindowOpen ? 'ludo' : currentTab;
    updatePresenceCurrentPage(currentUser.id, pageKey);
  }, [isProfileReady, currentUser.id, activeRoom?.id, isLudoFullWindowOpen, currentTab]);

  useEffect(() => {
    if (!isProfileReady || !currentUser.id) return;
    let isBaseline = true;
    let hadActiveBroadcast = false;
    const unsub = subscribeToOwnerBroadcast((b) => {
      setActiveOwnerBroadcast(b);
      if (b?.id && b.active && b.message) {
        hadActiveBroadcast = true;
        const broadcastKey = `${b.id}::${b.message}`;
        if (broadcastKey !== seenBroadcastIdRef.current) {
          const isNewAfterMount = !isBaseline || Date.now() - (b.createdAt || 0) < 25000;
          seenBroadcastIdRef.current = broadcastKey;
          setDismissedBroadcastId(null);
          if (isNewAfterMount) {
            sounds.playBroadcast();
            pushLiveAlertBanner({
              id: `owner-bcast-${b.id}`,
              senderId: b.senderId || currentUser.id,
              senderName: b.senderName || 'الإدارة العامة',
              senderAvatar: b.senderAvatar || '',
              preview: b.message,
              typeBadge: 'الآن • تعميم عام من الإدارة 📢',
              primaryLabel: 'حسناً',
              onPrimary: () => {
                setDismissedBroadcastId(b.id);
              },
            });
            if (typeof document !== 'undefined' && document.hidden && b.senderId !== currentUser.id) {
              triggerExternalBrowserNotification(
                `📢 تعميم إداري من ${b.senderName || 'الإدارة العامة'}`,
                b.message,
                {},
                () => {
                  setDismissedBroadcastId(b.id);
                }
              );
            }
          }
        }
      } else if (!b && hadActiveBroadcast && !isBaseline) {
        hadActiveBroadcast = false;
        seenBroadcastIdRef.current = null;
        sounds.playBroadcast();
        pushLiveAlertBanner({
          id: `owner-bcast-stop-${Date.now()}`,
          senderId: currentUser.id,
          senderName: 'الإدارة العامة',
          senderAvatar: '',
          preview: 'تم إيقاف الإعلان العام وإلغاء تثبيته من الغرف',
          typeBadge: 'الآن • تحديث الإعلان الإداري ⏹️',
          primaryLabel: 'إغلاق',
          onPrimary: () => {},
        });
      }
      isBaseline = false;
    });
    return () => unsub();
  }, [isProfileReady, currentUser.id, pushLiveAlertBanner]);

  // Global top-level Promotion / Demotion / Ban listener (updates all connected users & current user immediately)
  useEffect(() => {
    if (!isProfileReady || !currentUser.id) return;
    const unsubPromos = subscribeToPromotions((promo: PromotionRecord) => {
      if (!promo?.id || seenPromotionIdsRef.current.has(promo.id)) return;
      seenPromotionIdsRef.current.add(promo.id);

      const kind = promo.announcementKind || 'promotion';
      const isSelf = promo.userId === currentUserRef.current.id;

      if (kind === 'ban' || kind === 'unban') {
        const banPatch: Partial<User> = {
          isBanned: Boolean(promo.isBanned),
          bannedUntil: promo.bannedUntil ?? null,
          ...(promo.reason ? { banReason: promo.reason } : promo.isBanned ? {} : { banReason: '' }),
        };
        applyUserPatchGlobally(promo.userId, banPatch);
        if (isSelf && promo.isBanned && activeRoomRef.current) {
          setActiveRoom(null);
        }
        sounds.playAdminNotice();
        pushLiveAlertBanner({
          id: `promo-${promo.id}`,
          senderId: promo.userId,
          senderName: promo.userName || 'عضو شات مصر',
          senderAvatar: promo.userAvatar || '',
          preview: promo.isBanned
            ? isSelf
              ? `تم حظر حسابك بواسطة ${promo.actorName}${promo.reason ? ` (${promo.reason})` : ''} 🚫`
              : `تم حظر ${promo.userName} بواسطة ${promo.actorName} 🚫`
            : isSelf
              ? `تم رفع الحظر عن حسابك بواسطة ${promo.actorName} ✅`
              : `تم فك الحظر عن ${promo.userName} بواسطة ${promo.actorName} ✅`,
          typeBadge: promo.isBanned ? 'الآن • قرار إداري بالحظر 🚫' : 'الآن • رفع الحظر الإداري ✅',
          primaryLabel: 'حسناً',
          onPrimary: () => {},
        });
        return;
      }

      const patch: Partial<User> = {
        role: promo.newRole,
        vipBadge: promo.vipBadge,
        rank: promo.rank,
        nameColor: promo.nameColor,
        frameStyle: promo.frameStyle,
      };
      applyUserPatchGlobally(promo.userId, patch);

      const rankLabel = promo.rank || promo.vipBadge || promo.newRole;
      if (kind === 'demotion') {
        sounds.playAdminNotice();
        pushLiveAlertBanner({
          id: `promo-${promo.id}`,
          senderId: promo.userId,
          senderName: promo.userName || 'عضو شات مصر',
          senderAvatar: promo.userAvatar || '',
          preview: isSelf
            ? `تم تعديل رتبتك إلى "${rankLabel}" بواسطة ${promo.actorName}`
            : `تم تحديث رتبة ${promo.userName} إلى "${rankLabel}"`,
          typeBadge: 'الآن • تحديث الرتبة الإداري 🛡️',
          primaryLabel: isSelf ? 'ملفي' : 'عرض',
          onPrimary: () => {},
        });
        return;
      }

      sounds.playPromotion();

      pushLiveAlertBanner({
        id: `promo-${promo.id}`,
        senderId: promo.userId,
        senderName: promo.userName || 'عضو شات مصر',
        senderAvatar: promo.userAvatar || '',
        preview: isSelf
          ? `مبروك! تم قبول ترقيتك إلى "${rankLabel}" بواسطة ${promo.actorName} 🎉`
          : `تهانينا لـ ${promo.userName}! تمت ترقيته إلى "${rankLabel}" 🎉`,
        typeBadge: isSelf ? 'الآن • تمت ترقيتك بنجاح 👑' : 'الآن • ترقية رتبة جديدة 👑',
        primaryLabel: isSelf ? 'ملفي' : 'تهنئة',
        onPrimary: () => {
          if (!isSelf && promo.userId) {
            handleOpenIncomingChat({
              senderId: promo.userId,
              senderName: promo.userName || 'عضو شات مصر',
              senderAvatar: promo.userAvatar || '',
            });
          }
        },
      });

      if (typeof document !== 'undefined' && document.hidden) {
        triggerExternalBrowserNotification(
          isSelf ? 'مبروك! تمت ترقية حسابك 👑' : `ترقية جديدة لـ ${promo.userName} 👑`,
          isSelf
            ? `تمت ترقيتك إلى "${rankLabel}" بواسطة ${promo.actorName}`
            : `حصل ${promo.userName} على رتبة "${rankLabel}"`,
          {},
          () => {}
        );
      }
    });
    return () => unsubPromos();
  }, [isProfileReady, currentUser.id, applyUserPatchGlobally, pushLiveAlertBanner]);

  const lastHiddenAtRef = useRef<number>(0);
  const hiddenOfflineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!isProfileReady || !currentUser.id) return;
    const clearHiddenTimer = () => {
      if (hiddenOfflineTimerRef.current) {
        clearTimeout(hiddenOfflineTimerRef.current);
        hiddenOfflineTimerRef.current = null;
      }
    };
    const resumeActiveSession = (isOnlineEvent = false) => {
      const me = currentUserRef.current;
      if (!me?.id) return;
      clearHiddenTimer();
      const hiddenDurationMs = lastHiddenAtRef.current > 0 ? Date.now() - lastHiddenAtRef.current : 0;
      lastHiddenAtRef.current = 0;
      recoverFirebaseNetwork(isOnlineEvent || hiddenDurationMs >= 1200).catch(() => {});
      syncSelfPresenceProfile(me);
      updatePresenceCurrentRoom(me.id, activeRoomRef.current?.id || null).catch(() => {});
      if (realtimeSocket.isConnected()) {
        realtimeSocket.registerUser(me);
        if (activeRoomRef.current) {
          realtimeSocket.joinRoom(activeRoomRef.current.id, me, Boolean(activeRoomRef.current.isPrivate));
        }
      } else {
        realtimeSocket.connect(me);
      }
      setReconcileEpoch((prev) => prev + 1);
      if (hiddenDurationMs > 2500) {
        const missedDms = totalUnreadMessagesCountRef.current;
        const missedNotifs = unreadNotificationsCountRef.current;
        if (missedDms > 0 || missedNotifs > 0) {
          sounds.playNotificationChime();
          const parts: string[] = [];
          if (missedDms > 0) parts.push(`${missedDms} رسالة خاصة غير مقروءة`);
          if (missedNotifs > 0) parts.push(`${missedNotifs} إشعار جديد`);
          toast.info(`أهلاً بعودتك! لديك ${parts.join(' و ')} 🔔`, {
            id: 'visibility_catchup_summary',
          });
        }
      }
    };
    const handleBeforeUnload = () => {
      clearHiddenTimer();
      if (getLocalActiveCall()) return;
      markUserPresenceOffline(currentUser.id, activeRoomRef.current?.id).catch(() => {});
    };
    const handleVisibilityChange = () => {
      const me = currentUserRef.current;
      if (!me?.id) return;
      if (document.visibilityState === 'hidden') {
        lastHiddenAtRef.current = Date.now();
        clearHiddenTimer();
        if (getLocalActiveCall()) return;
        hiddenOfflineTimerRef.current = setTimeout(() => {
          hiddenOfflineTimerRef.current = null;
          if (typeof document !== 'undefined' && document.visibilityState !== 'hidden') return;
          if (getLocalActiveCall()) return;
          markUserPresenceOffline(me.id, activeRoomRef.current?.id).catch(() => {});
        }, 20000);
      } else if (document.visibilityState === 'visible') {
        resumeActiveSession(false);
      }
    };
    const handleOnline = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        resumeActiveSession(true);
      }
    };
    window.addEventListener('pagehide', handleBeforeUnload);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearHiddenTimer();
      window.removeEventListener('pagehide', handleBeforeUnload);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isProfileReady, currentUser.id]);

  // Daily Auto-Backup Scheduler for Primary Owner (once per day after 3:00 AM)
  useEffect(() => {
    if (!isProfileReady || currentUser.role !== 'owner') return;
    const now = new Date();
    if (now.getHours() < 3) return;
    const todayKey = now.toISOString().slice(0, 10);
    try {
      if (localStorage.getItem('shat_masr_last_auto_backup_day') === todayKey) return;
      localStorage.setItem('shat_masr_last_auto_backup_day', todayKey);
    } catch {}
    createDailyBackupSnapshot(currentUser.id, globalOnlineUsersRef.current, rooms.length).catch(() => {});
  }, [isProfileReady, currentUser.id, currentUser.role, rooms.length]);

  // 1. Initialize Real-Time WebSocket Connection across all devices (gated until mandatory profile complete)
  useEffect(() => {
    if (!isProfileReady) return;
    const activeUser = currentUserRef.current;
    realtimeSocket.connect(activeUser);

    let dbGlobalUsers: User[] = [];
    let wsGlobalUsers: User[] = [];

    const syncMergedGlobalPresence = () => {
      const nowTs = getServerNowMs();
      const isBrowserOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
      setGlobalOnlineUsers(prev => {
        if (!isBrowserOnline && dbGlobalUsers.length <= 1 && wsGlobalUsers.length <= 1 && prev.length > 1) {
          return prev;
        }
        const self = currentUserRef.current;
        const map = new Map<string, User>();
        map.set(self.id, { ...self, isOnline: self.status !== 'offline', lastSeen: nowTs });

        wsGlobalUsers.forEach(u => {
          if (!u || !u.id || u.id === self.id || u.status === 'offline' || u.isOnline === false) return;
          const seenMs = resolveTimestampMs(u.lastSeen ?? (u as any).lastSeenMs ?? (u as any).joinedAt) || nowTs;
          const candidate: User = { ...u, isOnline: true, lastSeen: seenMs };
          if (isUserTrulyOnline(candidate, nowTs)) {
            map.set(u.id, { ...map.get(u.id), ...candidate });
          }
        });

        dbGlobalUsers.forEach(u => {
          if (u && u.id && u.id !== self.id && isUserTrulyOnline(u, nowTs)) {
            map.set(u.id, { ...map.get(u.id), ...u, isOnline: true });
          }
        });

        const nextList = Array.from(map.values());
        return areUserListsEqual(prev, nextList, self.id) ? prev : nextList;
      });
    };

    // Listen to both RTDB global presence and WebSocket live global presence
    const unsubFirestorePresence = subscribeToGlobalPresence(activeUser, (liveUsers) => {
      dbGlobalUsers = Array.isArray(liveUsers) ? liveUsers : [];
      syncMergedGlobalPresence();
    });
    const unsubWsGlobalPresence = realtimeSocket.subscribeToGlobalPresence((wsUsers) => {
      wsGlobalUsers = Array.isArray(wsUsers) ? wsUsers : [];
      syncMergedGlobalPresence();
    });

    // Automatically re-register user, room, and Firestore/RTDB presence on socket reconnect
    const unsubReconnect = realtimeSocket.subscribeToReconnectSuccess(() => {
      const me = currentUserRef.current;
      realtimeSocket.registerUser(me);
      syncSelfPresenceProfile(me);
      const currentRoom = activeRoomRef.current;
      updatePresenceCurrentRoom(me.id, currentRoom?.id || null);
      if (currentRoom) {
        realtimeSocket.joinRoom(currentRoom.id, me);
      }
    });

    // Listen to admin actions (instant VIP, ban, mute, coins, rank/color/frame)
    const unsubAdmin = realtimeSocket.subscribeToAdminEvents((targetUserId, updates) => {
      applyUserPatchGlobally(targetUserId, updates);
    });

    // Announce new user logins to connected members in real time.
    const unsubGlobalJoin = realtimeSocket.subscribeToGlobalUserJoined((joinedUser) => {
      if (!joinedUser?.id || joinedUser.id === currentUser.id) return;
      const joinedName = String(joinedUser.name || 'عضو شات مصر');
      pushLiveAlertBanner({
        id: `global-login-${joinedUser.id}-${Date.now()}`,
        senderId: joinedUser.id,
        senderName: joinedName,
        senderAvatar: joinedUser.avatar || '',
        preview: 'دخل شات مصر الآن 👋',
        typeBadge: 'الآن • عضو جديد متصل',
        primaryLabel: 'حسناً',
        onPrimary: () => {},
      });
      if (typeof document !== 'undefined' && document.hidden) {
        triggerExternalBrowserNotification(
          `${joinedName} دخل شات مصر الآن 👋`,
          'عضو جديد متصل الآن',
          {},
          () => {}
        );
      }
    });

    // Announce logout only after the user's final active socket disconnects.
    const unsubGlobalLeave = realtimeSocket.subscribeToGlobalUserLeft((leftUser) => {
      if (!leftUser?.id || leftUser.id === currentUser.id) return;
      const leftName = String(leftUser.name || 'عضو شات مصر');
      pushLiveAlertBanner({
        id: `global-logout-${leftUser.id}-${Date.now()}`,
        senderId: leftUser.id,
        senderName: leftName,
        senderAvatar: leftUser.avatar || '',
        preview: 'غادر شات مصر الآن',
        typeBadge: 'الآن • تسجيل خروج',
        primaryLabel: 'حسناً',
        onPrimary: () => {},
      });
      if (typeof document !== 'undefined' && document.hidden) {
        triggerExternalBrowserNotification(
          `${leftName} غادر شات مصر`,
          'تم تسجيل خروج العضو',
          {},
          () => {}
        );
      }
    });

    // Real-time App Update Notice Banner (once per version)
    const unsubAppUpdate = subscribeToAppUpdateNotices((notice) => {
      try {
        if (localStorage.getItem(`seen_update_for_version_${notice.version}`) === 'true') {
          return;
        }
      } catch {}
      setAppUpdateNotice(notice);
    });

    // Live Last Message Preview & Registered Users/Counters immediately via RTDB onValue (zero artificial delay)
    let isEffectDisposed = false;
    const unsubRoomLastMsgs = subscribeToAllRoomLastMessages((lastMsgMap) => {
      setRooms(prev => {
        let changed = false;
        const next = prev.map(r => {
          const lm = lastMsgMap[r.id];
          if (!lm) return r;
          if (
            r.lastMessage?.timestamp === lm.timestamp &&
            r.lastMessage?.content === lm.content &&
            r.lastMessage?.senderName === lm.senderName
          ) {
            return r;
          }
          changed = true;
          return { ...r, lastMessage: lm };
        });
        return changed ? next : prev;
      });
    });

    const usersDirSafetyTimer = setTimeout(() => {
      if (!isEffectDisposed) setHasLoadedUsersDirectory(true);
    }, 3000);

    const unsubRegisteredUsers = subscribeToRegisteredUsersCount((paidCount, paidUsers, allUsers, hasServerDirectory) => {
      if (hasServerDirectory) {
        clearTimeout(usersDirSafetyTimer);
        setHasLoadedUsersDirectory(true);
      }
      setRegisteredUsersCount((prev) => (prev !== paidCount ? paidCount : prev));
      if (Array.isArray(paidUsers)) {
        setPaidRegisteredUsers(paidUsers);
      }
      const directoryList = Array.isArray(allUsers) && allUsers.length > 0 ? allUsers : paidUsers;
      if (directoryList && directoryList.length > 0) {
        setAllRegisteredUsers((prev) => {
          if (!hasServerDirectory && prev.length > directoryList.length) return prev;
          if (directoryList.length <= 1 && prev.length > 1) return prev;
          return directoryList;
        });
      } else if (hasServerDirectory && Array.isArray(allUsers) && allUsers.length === 0) {
        setAllRegisteredUsers([]);
      }

    });

    // Listen to room background theme updates across all rooms (silent no-op if unchanged)
    const unsubRoomBgs = realtimeSocket.subscribeToAllRoomBackgrounds((backgrounds) => {
      setRooms(prev => {
        let changed = false;
        const next = prev.map(r => {
          const serverTheme = backgrounds[r.id];
          const normalized = serverTheme && serverTheme !== 'default' ? serverTheme : undefined;
          if (r.backgroundTheme === normalized) return r;
          changed = true;
          return { ...r, backgroundTheme: normalized };
        });
        return changed ? next : prev;
      });
      setActiveRoom(prev => {
        if (!prev) return prev;
        const serverTheme = backgrounds[prev.id];
        const normalized = serverTheme && serverTheme !== 'default' ? serverTheme : undefined;
        return prev.backgroundTheme === normalized ? prev : { ...prev, backgroundTheme: normalized };
      });
    });

    // Listen to room lock status across all rooms (silent no-op if unchanged)
    const unsubRoomLocks = subscribeToAllRoomLocks((locks) => {
      setRooms(prev => {
        let changed = false;
        const next = prev.map(r => {
          const nextLocked = Boolean(locks[r.id]);
          if (Boolean(r.isLocked) === nextLocked) return r;
          changed = true;
          return { ...r, isLocked: nextLocked };
        });
        return changed ? next : prev;
      });
      setActiveRoom(prev => {
        if (!prev) return prev;
        const nextLocked = Boolean(locks[prev.id]);
        return Boolean(prev.isLocked) === nextLocked ? prev : { ...prev, isLocked: nextLocked };
      });
    });

    // Listen to incoming WebRTC calls targeting current user (WebSocket + Firestore/RTDB relay)
    const processedCallSignals = new Set<string>();
    const processedOfferCallIds = new Set<string>();
    const endedCallIds = new Set<string>();
    const earlyIceByCallId = new Map<string, any[]>();
    const handleIncomingCallSignal = (signal: any) => {
      const me = currentUserRef.current;
      if (!signal) return;
      if (signal.targetUserId && signal.targetUserId !== me.id) return;
      if (signal.signalId) {
        if (processedCallSignals.has(signal.signalId)) return;
        processedCallSignals.add(signal.signalId);
        if (processedCallSignals.size > 200) {
          const oldest = processedCallSignals.values().next().value;
          if (oldest) processedCallSignals.delete(oldest);
        }
      }

      if (signal.type === 'ice_candidate' && signal.candidate && signal.callId) {
        const cId = String(signal.callId);
        if (!endedCallIds.has(cId)) {
          const buf = earlyIceByCallId.get(cId) || [];
          if (buf.length < 50) {
            buf.push(signal.candidate);
            earlyIceByCallId.set(cId, buf);
          }
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('shatmasr:call_early_ice', {
                detail: { callId: cId, candidate: signal.candidate, signalId: signal.signalId },
              })
            );
          }
        }
        return;
      }

      if (signal.type === 'call_end' || signal.type === 'call_reject') {
        if (signal.callId) {
          endedCallIds.add(String(signal.callId));
          earlyIceByCallId.delete(String(signal.callId));
        }
        setIncomingCall((prev) => {
          // If CallModal is already mounted for this call (incoming or outgoing), let CallModal handle & delete cleanly
          if (prev || getLocalActiveCall()) return prev;
          if (signal.signalId) {
            deleteFirestoreCallSignal(me.id, signal.signalId);
          }
          return null;
        });
        return;
      }

      if (signal.type !== 'call_offer') return;
      if (!signal.fromUserId || signal.fromUserId === me.id) return;

      // Consume the offer signal from Firestore/RTDB so refreshes don't replay stale calls
      if (signal.signalId) {
        deleteFirestoreCallSignal(me.id, signal.signalId);
      }

      // Ignore stale or already-ended call offers
      const offerTs = Number(signal.createdAt ?? signal.createdAtMs ?? 0);
      if (offerTs > 0 && getServerNowMs() - offerTs > 45000) {
        return;
      }
      const incomingCallId = signal.callId ? String(signal.callId) : `${signal.fromUserId}_${signal.signalId || Date.now()}`;
      if (endedCallIds.has(incomingCallId)) return;
      if (processedOfferCallIds.has(incomingCallId)) return;
      processedOfferCallIds.add(incomingCallId);
      if (processedOfferCallIds.size > 100) {
        const oldestOffer = processedOfferCallIds.values().next().value;
        if (oldestOffer) processedOfferCallIds.delete(oldestOffer);
      }

      const bufferedEarlyIce = earlyIceByCallId.get(incomingCallId) || [];
      earlyIceByCallId.delete(incomingCallId);

      // Prevent overlapping calls if user is already in an active outgoing or incoming call
      const activeLocalCall = getLocalActiveCall();
      if (activeLocalCall && activeLocalCall.callId !== incomingCallId) {
        console.log('[Call] Busy - rejecting overlapping incoming call', {
          incomingCallId,
          activeCallId: activeLocalCall.callId,
        });
        const busyPayload = {
          type: 'call_busy',
          fromUserId: me.id,
          targetUserId: signal.fromUserId,
          callId: signal.callId,
          signalId: `sig_busy_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        };
        realtimeSocket.sendCallSignal(signal.fromUserId, busyPayload);
        sendFirestoreCallSignal(signal.fromUserId, busyPayload).catch(() => {});
        return;
      }

      setIncomingCall((prev) => {
        if (prev && prev.peer.id !== signal.fromUserId) {
          // Already handling another caller's call: reply busy
          console.log('[Call] Busy - rejecting overlapping incoming call', {
            incomingCallId,
            activePeerId: prev.peer.id,
          });
          const busyPayload = {
            type: 'call_busy',
            fromUserId: me.id,
            targetUserId: signal.fromUserId,
            callId: signal.callId,
            signalId: `sig_busy_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          };
          realtimeSocket.sendCallSignal(signal.fromUserId, busyPayload);
          sendFirestoreCallSignal(signal.fromUserId, busyPayload).catch(() => {});
          return prev;
        }
        sounds.playNotificationChime();
        return {
          peer: {
            id: signal.fromUserId,
            name: signal.callerName || 'عضو متصل',
            username: (signal.callerName || 'member').toLowerCase(),
            avatar: signal.callerAvatar || '',
            bio: 'عضو في شات مصر',
            country: 'مصر',
            countryFlag: signal.callerFlag || '🇪🇬',
            role: 'member',
            coins: 0,
            earningsEgp: 0,
            earningsUsd: 0,
            vipBadge: '',
            frameStyle: 'border-slate-300',
            profileWallpaper: '',
            fontPreference: 'cairo',
            isOnline: true,
            status: 'online',
            joinedAt: new Date().toISOString(),
            gender: 'male',
            level: 1,
            likesReceived: 0,
            giftsReceivedCount: 0,
            badges: [],
          },
          callType: signal.callType === 'video' ? 'video' : 'audio',
          signal: bufferedEarlyIce.length > 0 ? { ...signal, _earlyIce: bufferedEarlyIce } : signal,
        };
      });
    };

    const unsubCalls = realtimeSocket.subscribeToCallSignals(handleIncomingCallSignal);
    const unsubFirestoreCalls = subscribeToFirestoreCallSignals(activeUser.id, handleIncomingCallSignal);

    // Real-time per-room online users counts across ALL rooms (from presence/{uid}.currentRoom)
    const unsubRoomOnlineCounts = subscribeToAllRoomsOnlineCounts(activeUser.id, (countsMap) => {
      setRooms((prev) => {
        let changed = false;
        const next = prev.map((r) => {
          const nextCount = Math.max(0, Number(countsMap[r.id]) || 0);
          if (r.activeUsers !== nextCount) {
            changed = true;
            return { ...r, activeUsers: nextCount };
          }
          return r;
        });
        return changed ? next : prev;
      });
    });

    // Real-time created & closed rooms sync across all devices
    const unsubCreatedRooms = subscribeToCreatedRooms((createdRooms, closedIds) => {
      setRooms((prev) => {
        const defaultMap = new Map(INITIAL_ROOMS.map((r) => [r.id, r]));
        const mergedMap = new Map<string, Room>();
        for (const r of prev) {
          if (!r?.id || r.id === 'room_egypt2' || closedIds.has(r.id)) continue;
          mergedMap.set(r.id, r);
        }
        for (const cr of createdRooms) {
          if (!cr?.id || cr.id === 'room_egypt2' || closedIds.has(cr.id) || cr.isClosed) continue;
          const existing = mergedMap.get(cr.id);
          mergedMap.set(cr.id, {
            ...cr,
            activeUsers: existing?.activeUsers ?? cr.activeUsers ?? 0,
            lastMessage: existing?.lastMessage ?? cr.lastMessage,
            backgroundTheme: existing?.backgroundTheme ?? cr.backgroundTheme,
            isLocked: typeof existing?.isLocked === 'boolean' ? existing.isLocked : cr.isLocked,
          });
        }
        for (const def of INITIAL_ROOMS) {
          if (!mergedMap.has(def.id)) {
            mergedMap.set(def.id, defaultMap.get(def.id)!);
          }
        }
        const nextList = Array.from(mergedMap.values()).sort((a, b) => {
          const aOff = OFFICIAL_PUBLIC_ROOM_IDS.has(a.id) ? 1 : 0;
          const bOff = OFFICIAL_PUBLIC_ROOM_IDS.has(b.id) ? 1 : 0;
          if (aOff !== bOff) return bOff - aOff;
          return (b.createdAt || 0) - (a.createdAt || 0);
        });
        return nextList;
      });

      const currentActive = activeRoomRef.current;
      if (currentActive && closedIds.has(currentActive.id)) {
        closeAllModals();
        setActiveRoom(null);
        toast.info('تم إغلاق الغرفة بواسطة المضيف');
      }
    });

    // Immediate WebSocket room-closed kick & list cleanup
    const unsubRoomClosed = realtimeSocket.subscribeToRoomClosed(({ roomId, reason }) => {
      if (!roomId || OFFICIAL_PUBLIC_ROOM_IDS.has(roomId)) return;
      setRooms((prev) => {
        const next = prev.filter((r) => r.id !== roomId);
        try {
          localStorage.setItem('arab_chat_rooms', JSON.stringify(next));
        } catch {}
        return next;
      });
      if (activeRoomRef.current?.id === roomId) {
        closeAllModals();
        setActiveRoom(null);
        toast.info(reason || 'تم إغلاق الغرفة بواسطة المضيف');
      }
    });

    return () => {
      isEffectDisposed = true;
      clearTimeout(usersDirSafetyTimer);
      unsubFirestorePresence();
      unsubWsGlobalPresence();
      unsubRegisteredUsers();
      unsubRoomOnlineCounts();
      unsubCreatedRooms();
      unsubRoomClosed();
      unsubReconnect();
      unsubAdmin();
      unsubGlobalJoin();
      unsubGlobalLeave();
      unsubAppUpdate();
      unsubRoomLastMsgs();
      unsubRoomBgs();
      unsubRoomLocks();
      unsubCalls();
      unsubFirestoreCalls();
    };
  }, [currentUser.id, currentUser.sessionId, isProfileReady, deviceId]);

  // Auto-close empty custom rooms (excluding official Egypt 1 & Egypt 2) with safe grace & debounce
  const emptyRoomTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  useEffect(() => {
    if (!isProfileReady) return;
    const now = Date.now();
    const candidateIds = new Set<string>();

    rooms.forEach((room) => {
      if (!room?.id || OFFICIAL_PUBLIC_ROOM_IDS.has(room.id)) return;
      if (activeRoom?.id === room.id) return;
      const ageMs = now - (room.createdAt || 0);
      if (ageMs < 15000) return;
      if ((room.activeUsers || 0) === 0) {
        candidateIds.add(room.id);
        if (!emptyRoomTimersRef.current.has(room.id)) {
          const timer = setTimeout(() => {
            emptyRoomTimersRef.current.delete(room.id);
            closeRoomInDB(room.id, 'auto_empty').catch(() => {});
            realtimeSocket.sendRoomClosed(room.id, 'auto_empty');
            setRooms((prev) => prev.filter((r) => r.id !== room.id));
          }, 5500);
          emptyRoomTimersRef.current.set(room.id, timer);
        }
      }
    });

    emptyRoomTimersRef.current.forEach((timer, rId) => {
      if (!candidateIds.has(rId)) {
        clearTimeout(timer);
        emptyRoomTimersRef.current.delete(rId);
      }
    });
  }, [rooms, activeRoom?.id, isProfileReady]);

  useEffect(() => {
    return () => {
      emptyRoomTimersRef.current.forEach((t) => clearTimeout(t));
      emptyRoomTimersRef.current.clear();
    };
  }, []);

  // Visitors counter is bound live to total registered/guest users directory (allUsers.length).

  // Lightweight Owner/Admin real-time pending decision listener (Payments/VIP upgrades + User Reports)
  const isCurrentAdminOrOwner = isUserAdminOrOwner(currentUser) || isUserAdmin(currentUser);
  useEffect(() => {
    if (!isProfileReady || !isCurrentAdminOrOwner) {
      setOwnerPendingSummary({
        pendingPaymentsCount: 0,
        pendingReportsCount: 0,
        totalPendingCount: 0,
        latestPendingPayment: null,
        latestPendingReport: null,
      });
      return;
    }

    const unsubPending = subscribeToOwnerPendingItems((summary) => {
      setOwnerPendingSummary(summary);
      const prev = prevOwnerPendingRef.current;
      const latestPayId = summary.latestPendingPayment?.id || null;
      const latestRepId = summary.latestPendingReport?.id || null;

      const isFirstLoad = prev.payments === -1;
      const hasNewPayment =
        (isFirstLoad && summary.pendingPaymentsCount > 0) ||
        (!isFirstLoad &&
          (summary.pendingPaymentsCount > prev.payments ||
            (latestPayId && latestPayId !== prev.latestPayId && summary.pendingPaymentsCount > 0)));
      const hasNewReport =
        (isFirstLoad && summary.pendingReportsCount > 0) ||
        (!isFirstLoad &&
          (summary.pendingReportsCount > prev.reports ||
            (latestRepId && latestRepId !== prev.latestRepId && summary.pendingReportsCount > 0)));

      prevOwnerPendingRef.current = {
        payments: summary.pendingPaymentsCount,
        reports: summary.pendingReportsCount,
        latestPayId,
        latestRepId,
      };

      if (hasNewPayment || hasNewReport) {
        sounds.playNotificationChime();
      }
    });

    return () => {
      unsubPending();
      if (adminTopBannerTimerRef.current) clearTimeout(adminTopBannerTimerRef.current);
    };
  }, [isProfileReady, isCurrentAdminOrOwner]);

  const currentTabRef = useRef(currentTab);
  currentTabRef.current = currentTab;
  const isPrivateChatDrawerOpenRef = useRef(isPrivateChatDrawerOpen);
  isPrivateChatDrawerOpenRef.current = isPrivateChatDrawerOpen;
  const isInsidePrivateChatRef = useRef(isInsidePrivateChat);
  isInsidePrivateChatRef.current = isInsidePrivateChat;
  const targetChatUserRef = useRef(targetChatUser);
  targetChatUserRef.current = targetChatUser;
  const activePrivatePeerIdRef = useRef<string | null>(null);
  const handleActivePrivatePeerChange = useCallback((peerId: string | null) => {
    activePrivatePeerIdRef.current = peerId;
  }, []);

  const handleOpenIncomingChat = useCallback((toastItem: { senderId: string; senderName: string; senderAvatar: string }) => {
    dismissDmBanner(undefined, toastItem.senderId);
    clearUnreadForSender(toastItem.senderId);
    const existing = globalOnlineUsersRef.current.find(u => u.id === toastItem.senderId);
    const peer: User = existing || {
      id: toastItem.senderId,
      name: toastItem.senderName,
      username: toastItem.senderName.toLowerCase().replace(/\s+/g, '_'),
      avatar: toastItem.senderAvatar,
      bio: 'عضو في شات مصر',
      country: 'مصر',
      countryFlag: '🇪🇬',
      role: 'member',
      coins: 100,
      earningsEgp: 0,
      earningsUsd: 0,
      vipBadge: '',
      frameStyle: 'border-slate-700',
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
    setTargetChatUser(peer);
    setIsInsidePrivateChat(true);
    setIsPrivateChatDrawerOpen(true);
    sounds.playMessageReceived();
  }, [clearUnreadForSender, dismissDmBanner]);

  // Listen for real-time incoming direct messages across the entire app (supports registered users & online guests via ID/sessionId)
  useEffect(() => {
    const getConvId = (u1: string, u2: string) => [u1, u2].sort().join('_');

    const getDmNotifPrefs = (me: User) => {
      let dmNotifsEnabled = me.notificationPrefs?.directMessages !== false;
      let giftNotifsEnabled = me.notificationPrefs?.gifts !== false;
      try {
        const prefsRaw = localStorage.getItem(`user_notification_prefs_${me.id}`);
        if (prefsRaw) {
          const parsedPrefs = JSON.parse(prefsRaw);
          dmNotifsEnabled = parsedPrefs.directMessages !== false;
          giftNotifsEnabled = parsedPrefs.gifts !== false;
        }
      } catch {}
      return { dmNotifsEnabled, giftNotifsEnabled };
    };

    const handleIncomingDm = (rawMsg: any) => {
      if (!rawMsg) return;
      const me = currentUserRef.current;
      const isForMe =
        rawMsg.recipientId === me.id ||
        rawMsg.receiverId === me.id ||
        (!!me.sessionId && (rawMsg.recipientId === me.sessionId || rawMsg.receiverId === me.sessionId));

      if (rawMsg.senderId && rawMsg.senderId !== me.id && isForMe) {
        const convId = getConvId(me.id, rawMsg.senderId);
        if (rawMsg.id && rawMsg.senderId) {
          acknowledgePrivateMessageDelivered(convId, rawMsg.id).catch(() => {});
        }
        const activePeerId = activePrivatePeerIdRef.current || targetChatUserRef.current?.id;
        const isAppVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
        const isViewingThisSender =
          isAppVisible &&
          (isPrivateChatDrawerOpenRef.current || currentTabRef.current === 'chat') &&
          isInsidePrivateChatRef.current &&
          activePeerId === rawMsg.senderId;

        if (isViewingThisSender) {
          resetDirectChatUnreadInDB(me.id, rawMsg.senderId).catch(() => {});
        }

        const rawPreviewCandidate =
          rawMsg.type === 'gift' && rawMsg.gift
            ? `🎁 هدية: ${rawMsg.gift.name}`
            : rawMsg.type === 'voice'
            ? '🎙️ رسالة صوتية'
            : rawMsg.type === 'image'
            ? '🖼️ صورة مرفقة'
            : rawMsg.type === 'video'
            ? '🎥 مقطع فيديو'
            : String(rawMsg.content || rawMsg.text || '').trim();
        const isCipher =
          isEncryptedPayload(rawPreviewCandidate) ||
          rawPreviewCandidate.startsWith('ENC:') ||
          rawPreviewCandidate.startsWith('enc:') ||
          rawPreviewCandidate.startsWith('{');
        const msgPreview = !rawPreviewCandidate || isCipher ? 'رسالة جديدة' : rawPreviewCandidate;

        // Track per-sender unread incoming message count (deduplicated across WebSocket + BroadcastChannel)
        const dmDedupKey = rawMsg.tempId || rawMsg.clientId || rawMsg.id || `${rawMsg.senderId}_${rawMsg.timestamp || Date.now()}_${rawMsg.content || ''}`;
        if (!isViewingThisSender && !processedUnreadDmIdsRef.current.has(dmDedupKey)) {
          processedUnreadDmIdsRef.current.add(dmDedupKey);
          if (processedUnreadDmIdsRef.current.size > 500) {
            const firstKey = processedUnreadDmIdsRef.current.values().next().value;
            if (firstKey) processedUnreadDmIdsRef.current.delete(firstKey);
          }

          setUnreadSendersMap((prev) => {
            const existing = prev[rawMsg.senderId];
            const nextCount = (existing?.count || 0) + 1;
            const senderDisplayName = rawMsg.senderName || existing?.senderName || 'عضو شات مصر';
            return {
              ...prev,
              [rawMsg.senderId]: {
                senderId: rawMsg.senderId,
                senderName: senderDisplayName,
                senderAvatar: rawMsg.senderAvatar || existing?.senderAvatar || '',
                count: nextCount,
                lastMessage: msgPreview,
                lastTimestamp: rawMsg.timestamp || Date.now()
              }
            };
          });
        }

        // Persist incoming DM locally so visitors/members see it immediately when opening PrivateChatView
        try {
          const localKey = `direct_messages_${convId}`;
          const saved = localStorage.getItem(localKey);
          const list: any[] = saved ? JSON.parse(saved) : [];
          if (!list.some((m) => m.id === rawMsg.id)) {
            list.push({
              ...rawMsg,
              recipientId: me.id,
              status: rawMsg.status || 'delivered'
            });
            localStorage.setItem(localKey, JSON.stringify(list.slice(-60)));
          }
          const recentKey = `recent_direct_chats_${me.id}`;
          const savedRecent = localStorage.getItem(recentKey);
          const recents: any[] = savedRecent ? JSON.parse(savedRecent) : [];
          const existingRecent = recents.find((c) => c.chatId === convId || c.peerId === rawMsg.senderId);
          const nextRecent = [
            {
              chatId: convId,
              peerId: rawMsg.senderId,
              peerName: rawMsg.senderName || existingRecent?.peerName || 'عضو شات مصر',
              peerAvatar: rawMsg.senderAvatar || existingRecent?.peerAvatar || '',
              lastMessage: isCipher ? msgPreview : (rawMsg.content || rawMsg.text || msgPreview),
              lastTimestamp: rawMsg.timestamp || Date.now(),
              unreadCount: isViewingThisSender ? 0 : (Number(existingRecent?.unreadCount) || 0) + 1,
              isOnline: true
            },
            ...recents.filter((c) => c.chatId !== convId && c.peerId !== rawMsg.senderId)
          ];
          localStorage.setItem(recentKey, JSON.stringify(nextRecent.slice(0, 60)));
        } catch {}

        const { dmNotifsEnabled, giftNotifsEnabled } = getDmNotifPrefs(me);

        const toastPayload = {
          senderId: rawMsg.senderId,
          senderName: rawMsg.senderName || 'عضو شات مصر',
          senderAvatar: rawMsg.senderAvatar || ''
        };

        if (rawMsg.type === 'gift' && rawMsg.gift) {
          if (giftNotifsEnabled) {
            sounds.playGiftFanfare();
            toast.gift(`🎁 استلمت هدية جديدة من ${toastPayload.senderName}!`, {
              id: `dm_gift_${rawMsg.id}`,
              description: `${rawMsg.gift.icon || '🎁'} ${rawMsg.gift.name} (${rawMsg.gift.cost} كوينز)`,
              action: {
                label: 'عرض الهدية',
                onClick: () => handleOpenIncomingChat(toastPayload)
              }
            });
          }
        } else if (rawMsg.type === 'coins_transfer') {
          sounds.playCoinsReward();
          toast.coins(`🪙 تحويل كوينز من ${toastPayload.senderName}`, {
            id: `dm_coins_${rawMsg.id}`,
            description: rawMsg.content || 'تم تحويل كوينز إلى رصيدك',
            action: {
              label: 'فتح المحادثة',
              onClick: () => handleOpenIncomingChat(toastPayload)
            }
          });
        } else if (dmNotifsEnabled && !isViewingThisSender) {
          const bannerId = rawMsg.tempId || rawMsg.clientId || rawMsg.id || `dm_${rawMsg.senderId}_${rawMsg.timestamp || Date.now()}`;
          if (!processedBannerDmIdsRef.current.has(bannerId)) {
            processedBannerDmIdsRef.current.add(bannerId);
            if (processedBannerDmIdsRef.current.size > 500) {
              const firstKey = processedBannerDmIdsRef.current.values().next().value;
              if (firstKey) processedBannerDmIdsRef.current.delete(firstKey);
            }
            sounds.playPrivateMessageReceived();
            const safeDmPreview = (msgPreview || 'رسالة جديدة').trim().slice(0, 90);
            pushDmBanner({
              id: bannerId,
              senderId: toastPayload.senderId,
              senderName: toastPayload.senderName,
              senderAvatar: toastPayload.senderAvatar,
              preview: safeDmPreview,
            });
            if (!processedBrowserNotifDmIdsRef.current.has(bannerId)) {
              processedBrowserNotifDmIdsRef.current.add(bannerId);
              if (processedBrowserNotifDmIdsRef.current.size > 500) {
                const firstKey = processedBrowserNotifDmIdsRef.current.values().next().value;
                if (firstKey) processedBrowserNotifDmIdsRef.current.delete(firstKey);
              }
              triggerExternalBrowserNotification(
                `رسالة خاصة من ${toastPayload.senderName}`,
                safeDmPreview,
                { senderId: rawMsg.senderId },
                () => handleOpenIncomingChat(toastPayload)
              );
            }
          }
        }

        // Async decrypt preview if encrypted payload arrived over WebSocket or storage
        if (isCipher && isEncryptedPayload(rawPreviewCandidate)) {
          decryptChatText(rawPreviewCandidate, `dm:${convId}`)
            .then((plain) => {
              if (!plain || plain === rawPreviewCandidate || isEncryptedPayload(plain)) return;
              const cleanPlain = plain.trim().slice(0, 90);
              if (!cleanPlain) return;
              const bannerId = rawMsg.tempId || rawMsg.clientId || rawMsg.id || `dm_${rawMsg.senderId}_${rawMsg.timestamp || Date.now()}`;
              setUnreadSendersMap((prev) => {
                const cur = prev[rawMsg.senderId];
                if (!cur) return prev;
                return { ...prev, [rawMsg.senderId]: { ...cur, lastMessage: cleanPlain } };
              });
              setDmBannerList((prev) =>
                prev.map((item) => (item.id === bannerId ? { ...item, preview: cleanPlain } : item))
              );
              try {
                const recentKey = `recent_direct_chats_${me.id}`;
                const savedRecent = localStorage.getItem(recentKey);
                if (savedRecent) {
                  const recents: any[] = JSON.parse(savedRecent);
                  const updated = recents.map((c) =>
                    c.chatId === convId ? { ...c, lastMessage: cleanPlain } : c
                  );
                  localStorage.setItem(recentKey, JSON.stringify(updated));
                }
              } catch {}
            })
            .catch(() => {});
        }
      }
    };

    // 1. WebSocket direct message listener
    const unsubDm = realtimeSocket.subscribeToGlobalDirectMessages(handleIncomingDm);

    // 2. Real-time RTDB /privateMessages global listener for post-session incoming unread DMs
    const unsubRtdbNewDms = isProfileReady && currentUser.id
      ? subscribeToRtdbNewPrivateMessages(currentUser.id, (newMsgs) => {
          const me = currentUserRef.current;
          const activePeerId = activePrivatePeerIdRef.current || targetChatUserRef.current?.id;
          const isAppVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
          const { dmNotifsEnabled } = getDmNotifPrefs(me);

          newMsgs.forEach((msg) => {
            if (!msg.senderId || msg.senderId === me.id) return;
            const clearedAt = recentlyClearedPeerRef.current.get(msg.senderId) || 0;
            if (Date.now() - clearedAt < 2500) return;

            const isViewingThisSender =
              isAppVisible &&
              (isPrivateChatDrawerOpenRef.current || currentTabRef.current === 'chat') &&
              isInsidePrivateChatRef.current &&
              activePeerId === msg.senderId;

            if (isViewingThisSender) {
              resetDirectChatUnreadInDB(me.id, msg.senderId).catch(() => {});
              return;
            }

            const rawCandidate =
              msg.type === 'gift' && msg.gift
                ? `🎁 هدية: ${msg.gift.name}`
                : msg.type === 'voice'
                ? '🎙️ رسالة صوتية'
                : msg.type === 'image'
                ? '🖼️ صورة مرفقة'
                : msg.type === 'video'
                ? '🎥 مقطع فيديو'
                : String(msg.content || msg.text || '').trim();
            const isCipher =
              isEncryptedPayload(rawCandidate) ||
              rawCandidate.startsWith('ENC:') ||
              rawCandidate.startsWith('enc:') ||
              rawCandidate.startsWith('{');
            const preview = !rawCandidate || isCipher ? 'رسالة جديدة' : rawCandidate.slice(0, 90);
            const bannerId = (msg as any).tempId || (msg as any).clientId || msg.id || `rtdb_dm_${msg.senderId}_${msg.timestamp}`;

            if (!processedUnreadDmIdsRef.current.has(bannerId)) {
              processedUnreadDmIdsRef.current.add(bannerId);
              setUnreadSendersMap((prev) => {
                const existing = prev[msg.senderId];
                return {
                  ...prev,
                  [msg.senderId]: {
                    senderId: msg.senderId,
                    senderName: msg.senderName || existing?.senderName || 'عضو شات مصر',
                    senderAvatar: msg.senderAvatar || existing?.senderAvatar || '',
                    count: (existing?.count || 0) + 1,
                    lastMessage: preview,
                    lastTimestamp: Math.max(msg.timestamp || 0, existing?.lastTimestamp || 0),
                  },
                };
              });
            }

            if (dmNotifsEnabled && !processedBannerDmIdsRef.current.has(bannerId)) {
              processedBannerDmIdsRef.current.add(bannerId);
              sounds.playPrivateMessageReceived();
              pushDmBanner({
                id: bannerId,
                senderId: msg.senderId,
                senderName: msg.senderName,
                senderAvatar: msg.senderAvatar,
                preview,
              });
              if (!processedBrowserNotifDmIdsRef.current.has(bannerId)) {
                processedBrowserNotifDmIdsRef.current.add(bannerId);
                triggerExternalBrowserNotification(
                  `رسالة خاصة من ${msg.senderName}`,
                  preview,
                  { senderId: msg.senderId },
                  () =>
                    handleOpenIncomingChat({
                      senderId: msg.senderId,
                      senderName: msg.senderName,
                      senderAvatar: msg.senderAvatar,
                    })
                );
              }
            }

            if (isCipher && isEncryptedPayload(rawCandidate)) {
              decryptChatText(rawCandidate, `dm:${msg.convId}`)
                .then((plain) => {
                  if (!plain || plain === rawCandidate || isEncryptedPayload(plain)) return;
                  const cleanPlain = plain.trim().slice(0, 90);
                  if (!cleanPlain) return;
                  setUnreadSendersMap((prev) => {
                    const cur = prev[msg.senderId];
                    if (!cur) return prev;
                    return { ...prev, [msg.senderId]: { ...cur, lastMessage: cleanPlain } };
                  });
                  setDmBannerList((prev) =>
                    prev.map((item) => (item.id === bannerId ? { ...item, preview: cleanPlain } : item))
                  );
                })
                .catch(() => {});
            }
          });
        })
      : () => {};

    // 3. Real-time Firestore + RTDB Unread Counter listener (/privateMessages + privateChats + user_direct_chats)
    const mountTimeMs = Date.now();
    const lastSeenCountBySender = new Map<string, number>();
    const lastSeenMsgIdBySender = new Map<string, string>();
    const pendingCipherBannerIds = new Set<string>();

    const unsubDbUnread = isProfileReady && currentUser.id
      ? subscribeToUnreadMessagesCount(currentUser.id, (records) => {
          const now = Date.now();
          if (now - recentlyClearedAllAtRef.current < 2500) return;

          const activePeerId = activePrivatePeerIdRef.current || targetChatUserRef.current?.id;
          const isAppVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
          const me = currentUserRef.current;
          const { dmNotifsEnabled } = getDmNotifPrefs(me);

          const activeRecordMap = new Map<string, typeof records[number]>();
          const notificationsToFire: Array<{
            id: string;
            senderId: string;
            senderName: string;
            senderAvatar: string;
            preview: string;
          }> = [];
          const cipherUpdates: Array<{ id: string; preview: string }> = [];
          const activeSenderIds = new Set<string>();

          records.forEach((rec) => {
            if (!rec?.senderId || rec.senderId === currentUser.id) return;
            const clearedAt = recentlyClearedPeerRef.current.get(rec.senderId) || 0;
            if (now - clearedAt < 2500) return;
            const isViewingPeer =
              isAppVisible &&
              (isPrivateChatDrawerOpenRef.current || currentTabRef.current === 'chat') &&
              isInsidePrivateChatRef.current &&
              activePeerId === rec.senderId;
            if (isViewingPeer) {
              resetDirectChatUnreadInDB(currentUser.id, rec.senderId).catch(() => {});
              return;
            }

            activeSenderIds.add(rec.senderId);
            activeRecordMap.set(rec.senderId, rec);

            const msgIdKey = rec.lastMessageId || `dm_db_${rec.senderId}_${rec.lastTimestamp || 0}`;
            const rawMsgText = String(rec.lastMessage || '').trim();
            const isCipherPlaceholder = rawMsgText === '🔒 رسالة خاصة مشفرة';

            if (!isCipherPlaceholder && rawMsgText && pendingCipherBannerIds.has(msgIdKey)) {
              pendingCipherBannerIds.delete(msgIdKey);
              cipherUpdates.push({ id: msgIdKey, preview: rawMsgText.slice(0, 90) });
            }

            const prevCount = lastSeenCountBySender.get(rec.senderId) ?? 0;
            const prevMsgId = lastSeenMsgIdBySender.get(rec.senderId);
            const isNewMsgId = Boolean(rec.lastMessageId && rec.lastMessageId !== prevMsgId);
            const isCountIncreased = rec.count > prevCount;
            const msgTs = rec.lastTimestamp || 0;
            const arrivedAfterOpen = Boolean(msgTs && msgTs > mountTimeMs);
            const isBrandNewLiveUpdate =
              prevCount > 0 || prevMsgId !== undefined
                ? (isNewMsgId || isCountIncreased)
                : arrivedAfterOpen;

            lastSeenCountBySender.set(rec.senderId, rec.count);
            if (rec.lastMessageId) {
              lastSeenMsgIdBySender.set(rec.senderId, rec.lastMessageId);
            }

            if (
              msgIdKey &&
              isBrandNewLiveUpdate &&
              !processedUnreadDmIdsRef.current.has(msgIdKey) &&
              !processedBannerDmIdsRef.current.has(msgIdKey)
            ) {
              processedUnreadDmIdsRef.current.add(msgIdKey);
              processedBannerDmIdsRef.current.add(msgIdKey);
              if (dmNotifsEnabled) {
                const safePreview = (!rawMsgText || isCipherPlaceholder ? 'رسالة جديدة' : rawMsgText).slice(0, 90);
                if (isCipherPlaceholder) {
                  pendingCipherBannerIds.add(msgIdKey);
                }
                notificationsToFire.push({
                  id: msgIdKey,
                  senderId: rec.senderId,
                  senderName: rec.senderName || 'عضو شات مصر',
                  senderAvatar: rec.senderAvatar || '',
                  preview: safePreview,
                });
              }
            } else if (msgIdKey && !isBrandNewLiveUpdate) {
              processedUnreadDmIdsRef.current.add(msgIdKey);
            }
          });

          // Prune senders who were marked read so subsequent messages trigger cleanly
          Array.from(lastSeenCountBySender.keys()).forEach((sid) => {
            if (!activeSenderIds.has(sid)) {
              lastSeenCountBySender.delete(sid);
              lastSeenMsgIdBySender.delete(sid);
            }
          });

          setUnreadSendersMap((prev) => {
            const next: Record<string, UnreadSenderSummary> = {};
            const dbIds = new Set<string>();

            activeRecordMap.forEach((rec, senderId) => {
              dbIds.add(senderId);
              const prevEntry = prev[senderId];
              next[senderId] = {
                senderId,
                senderName: rec.senderName || prevEntry?.senderName || 'عضو شات مصر',
                senderAvatar: rec.senderAvatar || prevEntry?.senderAvatar || '',
                count: rec.count,
                lastMessage: rec.lastMessage || prevEntry?.lastMessage || 'رسالة خاصة',
                lastTimestamp: Math.max(rec.lastTimestamp || 0, prevEntry?.lastTimestamp || 0)
              };
            });

            // Keep any live WS-only unread entries briefly while Firestore/RTDB sync catches up
            Object.entries(prev).forEach(([peerId, entry]) => {
              if (!dbIds.has(peerId) && now - (entry.lastTimestamp || 0) < 25000) {
                const clearedAt = recentlyClearedPeerRef.current.get(peerId) || 0;
                if (now - clearedAt >= 2500) {
                  next[peerId] = entry;
                }
              }
            });

            return next;
          });

          if (cipherUpdates.length > 0) {
            setDmBannerList((prev) =>
              prev.map((item) => {
                const match = cipherUpdates.find((u) => u.id === item.id);
                return match ? { ...item, preview: match.preview } : item;
              })
            );
          }

          notificationsToFire.forEach((notif) => {
            sounds.playPrivateMessageReceived();
            pushDmBanner({
              id: notif.id,
              senderId: notif.senderId,
              senderName: notif.senderName,
              senderAvatar: notif.senderAvatar,
              preview: notif.preview,
            });
            if (!processedBrowserNotifDmIdsRef.current.has(notif.id)) {
              processedBrowserNotifDmIdsRef.current.add(notif.id);
              triggerExternalBrowserNotification(
                `رسالة خاصة من ${notif.senderName}`,
                notif.preview,
                { senderId: notif.senderId },
                () =>
                  handleOpenIncomingChat({
                    senderId: notif.senderId,
                    senderName: notif.senderName,
                    senderAvatar: notif.senderAvatar,
                  })
              );
            }
          });
        })
      : () => {};

    // 3. Multi-tab BroadcastChannel listener
    let bus: BroadcastChannel | null = null;
    try {
      bus = new BroadcastChannel('arab_chat_firestore_bus');
      bus.onmessage = (event) => {
        const data = event.data;
        if (data?.type === 'DIRECT_MESSAGE_UPDATE' && data.message) {
          handleIncomingDm(data.message);
        }
      };
    } catch {}

    return () => {
      unsubDm();
      unsubRtdbNewDms();
      unsubDbUnread();
      bus?.close();
    };
  }, [currentUser.id, currentUser.sessionId, isProfileReady, handleOpenIncomingChat, pushDmBanner]);

  // Initialize External Push Notifications (FCM / Service Worker / Browser Deep-Link) & save token per user
  useEffect(() => {
    initExternalPushNotifications(
      (payload) => {
        if (payload?.title || payload?.body) {
          toast.info(payload.title || 'إشعار جديد', { description: payload.body });
        }
      },
      (data) => {
        if (data?.openFriendRequests) {
          closeAllModals();
          setIsLudoFullWindowOpen(false);
          setIsFriendRequestsOpen(true);
        } else if (data?.senderId) {
          const found = globalOnlineUsersRef.current.find(u => u.id === data.senderId);
          handleOpenIncomingChat({
            senderId: data.senderId,
            senderName: found?.name || 'عضو شات مصر',
            senderAvatar: found?.avatar || '',
          });
        } else if (data?.roomId) {
          const targetRoom = roomsRef.current.find((r) => r.id === data.roomId);
          if (targetRoom) handleSelectRoom(targetRoom);
        } else if (data?.openForum) {
          setPendingForumJump({ postId: '', openSection: 'comments', seq: Date.now() });
          setActiveRoom(null);
          setCurrentTab('home');
        } else if (data?.storyId) {
          setPendingStoryJump({ storyId: data.storyId, openSection: 'comments', seq: Date.now() });
          setActiveRoom(null);
          setCurrentTab('home');
        } else if (data?.ludoMatchId) {
          closeAllModals();
          setActiveRoom(null);
          setCurrentTab('games');
          setIsLudoFullWindowOpen(true);
        }
      },
      isProfileReady && currentUser?.id ? currentUser.id : undefined
    );
  }, [isProfileReady, currentUser?.id, reconcileEpoch, handleOpenIncomingChat]);

  // Persist Rooms Changes
  useEffect(() => {
    localStorage.setItem('arab_chat_rooms', JSON.stringify(rooms));
  }, [rooms]);

  // Subscribe to real friend requests once user profile is ready (sorted newest-first)
  useEffect(() => {
    if (!isProfileReady || !currentUser.id) return;
    const unsub = subscribeToFriendRequests(currentUser.id, (reqs) => {
      const pending = reqs
        .filter(r => r.status === 'pending')
        .sort((a, b) => (b.timestamp || b.createdAt || 0) - (a.timestamp || a.createdAt || 0));
      setPendingFriendRequests(pending);
      // Keep request IDs marked as handled across overlapping RTDB/Firestore/socket snapshots.
      // Removing them merely because one source briefly omits a request caused repeated alerts.
      if (pending.length > 0) {
        const persistedKey = `shat_masr_seen_friend_requests_${currentUser.id}`;
        let persistedIds = new Set<string>();
        try {
          const raw = localStorage.getItem(persistedKey);
          const parsed = raw ? JSON.parse(raw) : [];
          if (Array.isArray(parsed)) persistedIds = new Set(parsed.filter((id) => typeof id === 'string'));
        } catch {}
        const unseen = pending.filter(
          (r) => !seenFriendBannerIdsRef.current.has(r.id) && !persistedIds.has(r.id)
        );
        if (unseen.length > 0) {
          const newest = unseen[0];
          seenFriendBannerIdsRef.current.add(newest.id);
          persistedIds.add(newest.id);
          try {
            localStorage.setItem(persistedKey, JSON.stringify(Array.from(persistedIds).slice(-300)));
          } catch {}
          setFriendReqBanner((prev) => {
            if (prev && prev.id === newest.id) return prev;
            return newest;
          });
          sounds.playFriendRequest();
          const senderDisplayName = newest.fromName || newest.senderName || 'عضو شات مصر';
          if (!isFriendRequestsOpenRef.current && !processedBrowserNotifFreqIdsRef.current.has(newest.id)) {
            processedBrowserNotifFreqIdsRef.current.add(newest.id);
            triggerExternalBrowserNotification(
              `طلب صداقة جديد من ${senderDisplayName}`,
              'اضغط لفتح طلبات الصداقة والقبول أو الرفض',
              { openFriendRequests: true, requestId: newest.id },
              () => {
                closeAllModals();
                setIsLudoFullWindowOpen(false);
                setIsFriendRequestsOpen(true);
              }
            );
          }
        }
      } else {
        setFriendReqBanner(null);
      }
    });
    return () => {
      unsub();
      if (friendReqBannerTimerRef.current) clearTimeout(friendReqBannerTimerRef.current);
    };
  }, [currentUser.id, isProfileReady, reconcileEpoch]);

  useEffect(() => {
    if (!isProfileReady || !currentUser.id) return;
    const recordAndNotifyAccept = (
      friendId: string,
      friendName: string,
      friendAvatar: string,
      dedupBaseTs: number
    ) => {
      if (!friendId || friendId === currentUser.id) return;
      const bucket = Math.floor((dedupBaseTs || Date.now()) / 8000);
      const dedupKey = `friend_accept_${friendId}`;
      if (seenFriendAcceptKeysRef.current.has(dedupKey)) return;
      seenFriendAcceptKeysRef.current.add(dedupKey);
      sounds.playFriendAccept();
      pushLiveAlertBanner({
        id: `friend-acc-${friendId}-${bucket}`,
        senderId: friendId,
        senderName: friendName || 'صديق جديد',
        senderAvatar: friendAvatar || '',
        preview: `تم تأكيد الصداقة مع ${friendName || 'صديقك'}! أصبحتما أصدقاء الآن 🎉`,
        typeBadge: 'الآن • صداقة جديدة 🤝',
        primaryLabel: 'مراسلة',
        onPrimary: () => {
          handleOpenIncomingChat({
            senderId: friendId,
            senderName: friendName || 'صديقك',
            senderAvatar: friendAvatar || '',
          });
        },
      });
      if (typeof document !== 'undefined' && document.hidden) {
        triggerExternalBrowserNotification(
          `تم تأكيد الصداقة مع ${friendName || 'صديقك'} 🤝`,
          'اضغط لبدء المحادثة الخاصة الآن',
          { senderId: friendId },
          () => {
            handleOpenIncomingChat({
              senderId: friendId,
              senderName: friendName || 'صديقك',
              senderAvatar: friendAvatar || '',
            });
          }
        );
      }
    };

    const onLocalAccept = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.friendId) {
        recordAndNotifyAccept(
          String(detail.friendId),
          String(detail.friendName || 'صديق جديد'),
          String(detail.friendAvatar || ''),
          Date.now()
        );
      } else {
        sounds.playFriendAccept();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('shatmasr:friend_accepted_local', onLocalAccept);
    }
    const unsubWsFriendAccept = realtimeSocket.subscribeToFriendEvents((ev) => {
      if (ev.type === 'FRIEND_ACCEPTED' && ev.userId === currentUser.id && ev.friendId) {
        recordAndNotifyAccept(
          String(ev.friendId),
          String(ev.friendName || 'صديق جديد'),
          String(ev.friendAvatar || ''),
          Date.now()
        );
      }
    });
    const unsubRtdbFriendOutcomes = subscribeToRtdbFriendRequestOutcomes(currentUser.id, {
      onAccepted: (ev) => {
        recordAndNotifyAccept(
          ev.targetId,
          ev.targetName,
          ev.targetAvatar || '',
          ev.timestamp
        );
      },
      onRejected: (ev) => {
        const bucket = Math.floor((ev.timestamp || Date.now()) / 8000);
        const dedupKey = `friend_reject_${ev.requestId || ev.targetId}`;
        if (seenFriendAcceptKeysRef.current.has(dedupKey)) return;
        seenFriendAcceptKeysRef.current.add(dedupKey);
        sounds.playNotificationChime();
        toast.info(`تم رفض طلب الصداقة من ${ev.targetName}`);
        pushLiveAlertBanner({
          id: `friend-rej-${ev.requestId}-${bucket}`,
          senderId: ev.targetId,
          senderName: ev.targetName || 'عضو شات مصر',
          senderAvatar: ev.targetAvatar || '',
          preview: `تم رفض طلب الصداقة من ${ev.targetName || 'هذا العضو'}`,
          typeBadge: 'الآن • طلب صداقة',
          primaryLabel: 'حسناً',
          onPrimary: () => {},
        });
      },
    });
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('shatmasr:friend_accepted_local', onLocalAccept);
      }
      unsubWsFriendAccept();
      unsubRtdbFriendOutcomes();
    };
  }, [currentUser.id, isProfileReady, handleOpenIncomingChat, pushLiveAlertBanner]);

  // Dedicated onSnapshot listener: Real-time Room Invitations (works inside active room & anywhere)
  useEffect(() => {
    if (!isProfileReady || !currentUser.id) return;
    const unsub = subscribeToRoomInvitations(currentUser.id, (invites) => {
      const next = invites.find(
        (inv) => inv.status === 'pending' && !dismissedRoomInviteIdsRef.current.has(inv.id)
      );
        if (next) {
          setIncomingRoomInvite((prev) => {
            if (prev?.id !== next.id) {
              sounds.playNotificationChime();
            }
            return next;
          });
        } else {
          setIncomingRoomInvite(null);
        }
      });
      return () => unsub();
    }, [currentUser.id, isProfileReady, reconcileEpoch]);

    // Dedicated onSnapshot listener: Owner Room Join Requests (from room cards / private rooms)
    useEffect(() => {
      if (!isProfileReady || !currentUser.id) return;
      const unsub = subscribeToOwnerRoomJoinRequests(currentUser.id, (reqs) => {
        const next = reqs.find(
          (req) => req.status === 'pending' && !dismissedOwnerJoinReqIdsRef.current.has(req.id)
        );
        if (next) {
          setOwnerRoomJoinRequest((prev) => {
            if (prev?.id !== next.id) {
              sounds.playNotificationChime();
            }
            return next;
          });
        } else {
          setOwnerRoomJoinRequest(null);
        }
      });
      return () => unsub();
    }, [currentUser.id, isProfileReady, reconcileEpoch]);

    // Dedicated onSnapshot listener: Incoming XO Game Challenges across all tabs & inside rooms
    const handleIncomingGameChallenges = useCallback((challenges: GameChallengeInvite[]) => {
      const next = challenges.find(
        (ch) => ch.status === 'pending' && !dismissedGameChallengeIdsRef.current.has(ch.matchId)
      );
      if (next) {
        setIncomingGameChallenge((prev) => {
          if (prev?.matchId !== next.matchId) {
            sounds.playNotificationChime();
          }
          return next;
        });
      } else {
        setIncomingGameChallenge(null);
      }
    }, []);
    useIncomingGameChallenges(currentUser.id, isProfileReady, handleIncomingGameChallenges);

    // Dedicated isolated onSnapshot listener: Incoming Ludo Invites
    const handleIncomingLudoInvites = useCallback((invites: LudoInvite[]) => {
      const next = invites.find(
        (inv) => inv.status === 'pending' && !dismissedLudoInviteIdsRef.current.has(inv.matchId)
      );
      if (next) {
        setIncomingLudoInvite((prev) => {
          if (prev?.matchId !== next.matchId && !notifiedLudoInviteIdsRef.current.has(next.matchId)) {
            notifiedLudoInviteIdsRef.current.add(next.matchId);
            sounds.playLudoInvite();
          }
          return next;
        });
      } else {
        setIncomingLudoInvite(null);
      }
    }, []);
    useIncomingLudoInvites(currentUser.id, isProfileReady, handleIncomingLudoInvites, reconcileEpoch);

    // Direct RTDB onValue listener on /ludoRooms/{roomId} -> open immediately when status === 'started' (zero setTimeout)
    const openLudoRoomWhenStarted = useCallback(
      (room: LudoMatchState, notifyAccepted: boolean) => {
        if (!room?.id) return;
        setWatchedLudoRoomRefs((prev) => prev.filter((r) => r.matchId !== room.id));
        if (seenLudoAcceptIdsRef.current.has(room.id)) return;
        seenLudoAcceptIdsRef.current.add(room.id);
        sounds.playLudoInvite();
        if (notifyAccepted) {
          toast.success('🎲 تم قبول دعوتك! انطلقت طاولة اللودو');
        }
        setAcceptedLudoMatchRef({ hostId: room.hostId || currentUser.id, matchId: room.id });
        closeAllModals();
        setActiveRoom(null);
        setCurrentTab('games');
        setIsLudoFullWindowOpen(true);
      },
      [currentUser.id]
    );

    const handleWatchedLudoRoomStarted = useCallback(
      (room: LudoMatchState) => {
        openLudoRoomWhenStarted(room, room.hostId === currentUser.id);
      },
      [openLudoRoomWhenStarted, currentUser.id]
    );
    useWatchedLudoRooms(watchedLudoRoomRefs, handleWatchedLudoRoomStarted, reconcileEpoch);

    // Dedicated isolated listener: Instant Ludo Invite Acceptance -> Ensure room is watched for status === 'started'
    const handleLudoAccepts = useCallback(
      (accepts: LudoAcceptNotice[]) => {
        const newest = accepts.find((a) => !seenLudoAcceptIdsRef.current.has(a.matchId));
        if (!newest) return;
        markLudoAcceptSeen(currentUser.id, newest.matchId).catch(() => {});
        registerWatchedLudoRoom(currentUser.id, newest.matchId);
      },
      [currentUser.id, registerWatchedLudoRoom]
    );
    useLudoAccepts(currentUser.id, isProfileReady, handleLudoAccepts, reconcileEpoch);

    // Direct RTDB onValue listener on /ludoRooms for host -> open immediately when status === 'started' (zero setTimeout)
    const handleHostLudoRoomStarted = useCallback(
      (room: LudoMatchState) => {
        openLudoRoomWhenStarted(room, true);
      },
      [openLudoRoomWhenStarted]
    );
    useHostStartedLudoRooms(currentUser.id, isProfileReady, handleHostLudoRoomStarted, reconcileEpoch);

    useEffect(() => {
      if (!isProfileReady || !currentUser.id) return;
      const unsubWsInvite = realtimeSocket.subscribeToLudoInvites((rawInv) => {
        const targetUid = rawInv?.toId || rawInv?.targetId;
        if (!rawInv || targetUid !== currentUser.id || rawInv.hostId === currentUser.id) return;
        if (dismissedLudoInviteIdsRef.current.has(rawInv.matchId)) return;
        setIncomingLudoInvite((prev) => {
          if (prev?.matchId !== rawInv.matchId && !notifiedLudoInviteIdsRef.current.has(rawInv.matchId)) {
            notifiedLudoInviteIdsRef.current.add(rawInv.matchId);
            sounds.playLudoInvite();
          }
          return rawInv;
        });
      });
      const unsubWsAccept = realtimeSocket.subscribeToLudoAccepts((rawAcc) => {
        if (!rawAcc || rawAcc.hostId !== currentUser.id || !rawAcc.matchId) return;
        handleLudoAccepts([rawAcc]);
      });
      return () => {
        unsubWsInvite();
        unsubWsAccept();
      };
    }, [isProfileReady, currentUser.id, handleLudoAccepts]);

    // Real-time social notifications (3 isolated listeners: general, forum likes/comments, story likes/comments)
    const [generalNotifications, setGeneralNotifications] = useState<RealtimeUserNotification[]>([]);
    const [forumNotifications, setForumNotifications] = useState<RealtimeUserNotification[]>([]);
    const [storyNotifications, setStoryNotifications] = useState<RealtimeUserNotification[]>([]);
    const [isAppUpdateNotifRead, setIsAppUpdateNotifRead] = useState(false);
    const seenNotifIdsRef = useRef<Set<string>>(new Set());
    const seenNotifContentKeysRef = useRef<Map<string, number>>(new Map());

    const realtimeNotifications = React.useMemo<RealtimeUserNotification[]>(() => {
      const byId = new Map<string, RealtimeUserNotification>();
      [...generalNotifications, ...forumNotifications, ...storyNotifications].forEach((n) => {
        if (!n?.id) return;
        const existing = byId.get(n.id);
        if (!existing) {
          byId.set(n.id, n);
        } else {
          byId.set(n.id, {
            ...existing,
            ...n,
            isRead: Boolean(existing.isRead || n.isRead),
          });
        }
      });
      return Array.from(byId.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }, [generalNotifications, forumNotifications, storyNotifications]);

    const realtimeNotificationsRef = useRef<RealtimeUserNotification[]>([]);
    realtimeNotificationsRef.current = realtimeNotifications;

    useEffect(() => {
      setIsAppUpdateNotifRead(false);
    }, [appUpdateNotice?.version]);

    useEffect(() => {
      if (!isProfileReady || !currentUser.id) return;
      const mountThresholdMs = getServerNowMs() - 8000;

      const handleNewRealtimeNotifs = (list: RealtimeUserNotification[]) => {
        for (const item of list) {
          if (!item.id || seenNotifIdsRef.current.has(item.id)) continue;
          seenNotifIdsRef.current.add(item.id);

          const notifContentKey = `${item.kind}::${item.actorId || ''}::${item.refId || item.message || ''}`;
          const prevSeenAt = seenNotifContentKeysRef.current.get(notifContentKey) || 0;
          const itemTs = item.createdAt || Date.now();
          if (Math.abs(itemTs - prevSeenAt) < 30000) continue;
          seenNotifContentKeysRef.current.set(notifContentKey, itemTs);
          if (seenNotifContentKeysRef.current.size > 300) {
            const firstKey = seenNotifContentKeysRef.current.keys().next().value;
            if (firstKey) seenNotifContentKeysRef.current.delete(firstKey);
          }

          if (!item.isRead && (item.createdAt || 0) >= mountThresholdMs && item.message) {
            const isLikeKind = item.kind === 'forum_like' || item.kind === 'story_like';
            const isCommentKind =
              item.kind === 'forum_comment' ||
              item.kind === 'story_comment' ||
              item.kind === 'forum_mention' ||
              item.kind === 'room_reply';
            const isForumInteractKind =
              item.kind === 'forum_like' ||
              item.kind === 'forum_comment' ||
              item.kind === 'forum_mention';
            const isStoryInteractKind =
              item.kind === 'story_like' ||
              item.kind === 'story_comment' ||
              item.kind === 'story_view' ||
              item.kind === 'story_follow';
            const isForumPostKind = item.kind === 'forum_post';
            const isStoryPostKind = item.kind === 'story';
            const isRoomCreatedKind = item.kind === 'room_created';
            const isRoomReplyKind = item.kind === 'room_reply';
            const isFriendAcceptKind = item.kind === 'friend_accept';
            const isLudoInviteKind = item.kind === 'ludo_invite';
            const isPromotionKind = item.kind === 'promotion';
            const isBroadcastKind = item.kind === 'broadcast';
            const isAdminNoticeKind =
              item.kind === 'admin_notice' ||
              item.kind === 'admin_mute' ||
              item.kind === 'admin_ban' ||
              item.kind === 'admin_kick' ||
              item.kind === 'admin_coins';

            const acceptFriendId = isFriendAcceptKind ? (item.actorId || item.refId || '') : '';
            const acceptDedupKey = acceptFriendId ? `friend_accept_${acceptFriendId}` : '';
            const alreadyAlertedFriendAccept = Boolean(
              isFriendAcceptKind && acceptDedupKey && seenFriendAcceptKeysRef.current.has(acceptDedupKey)
            );
            if (isFriendAcceptKind && acceptDedupKey) {
              seenFriendAcceptKeysRef.current.add(acceptDedupKey);
            }

            // Unify the request banner and bell notification into one audible event.
            if (item.kind === 'friend_request' && item.refId) {
              seenFriendBannerIdsRef.current.add(item.refId);
            }

            const alreadyAlertedViaFeed =
              (isForumPostKind && item.refId && seenLiveForumPostIdsRef.current.has(item.refId)) ||
              (isStoryPostKind && item.refId && seenLiveStoryIdsRef.current.has(item.refId)) ||
              (item.kind === 'friend_request' && item.refId && seenFriendBannerIdsRef.current.has(item.refId)) ||
              (isLudoInviteKind &&
                item.refId &&
                (incomingLudoInviteRef.current?.matchId === item.refId ||
                  dismissedLudoInviteIdsRef.current.has(item.refId))) ||
              alreadyAlertedFriendAccept;

            if (!alreadyAlertedViaFeed) {
              if (isLikeKind) {
                sounds.playLike();
              } else if (isCommentKind) {
                sounds.playComment();
              } else if (isStoryPostKind) {
                sounds.playNewStory();
              } else if (isForumPostKind) {
                sounds.playNewForumPost();
              } else if (isFriendAcceptKind) {
                sounds.playFriendAccept();
              } else if (isLudoInviteKind) {
                sounds.playLudoInvite();
              } else if (isPromotionKind) {
                sounds.playPromotion();
              } else if (isBroadcastKind) {
                sounds.playBroadcast();
              } else if (isAdminNoticeKind) {
                sounds.playAdminNotice();
              } else if (item.kind === 'friend_request') {
                sounds.playFriendRequest();
              } else {
                sounds.playNotificationChime();
              }
            }

            if (isForumPostKind && item.refId) {
              seenLiveForumPostIdsRef.current.add(item.refId);
            }
            if (isStoryPostKind && item.refId) {
              seenLiveStoryIdsRef.current.add(item.refId);
            }

            if (!alreadyAlertedViaFeed && (isForumInteractKind || isStoryInteractKind || isForumPostKind || isStoryPostKind)) {
              const isStoryTarget = isStoryInteractKind || isStoryPostKind;
              const unifiedAlertId =
                isForumPostKind && item.refId
                  ? `forum-post-${item.refId}`
                  : isStoryPostKind && item.refId
                  ? `story-${item.refId}`
                  : `notif-${item.id}`;
              pushLiveAlertBanner({
                id: unifiedAlertId,
                senderId: item.actorId || currentUser.id,
                senderName: item.actorName || (isStoryTarget ? 'إشعار قصة' : 'إشعار منتدى'),
                senderAvatar: item.actorAvatar || '',
                preview: item.message,
                typeBadge: isStoryPostKind
                  ? 'الآن • قصة جديدة من صديق'
                  : isForumPostKind
                  ? 'الآن • منشور جديد من صديق'
                  : isStoryInteractKind
                  ? 'الآن • تفاعل مع قصتك'
                  : 'الآن • تفاعل في المنتدى',
                primaryLabel: 'عرض',
                onPrimary: () => {
                  closeAllModals();
                  setIsLudoFullWindowOpen(false);
                  setActiveRoom(null);
                  setCurrentTab('home');
                  if (isStoryTarget && item.refId) {
                    setPendingStoryJump({
                      storyId: item.refId,
                      openSection: item.kind === 'story_like' ? 'likes' : 'comments',
                      seq: Date.now(),
                    });
                  } else if (item.refId) {
                    setPendingForumJump({
                      postId: item.refId,
                      openSection: item.kind === 'forum_like' ? 'likes' : 'comments',
                      seq: Date.now(),
                    });
                  }
                },
              });
            } else if (!alreadyAlertedFriendAccept && isFriendAcceptKind) {
              const friendId = item.actorId || item.refId || '';
              pushLiveAlertBanner({
                id: `notif-${item.id}`,
                senderId: friendId || currentUser.id,
                senderName: item.actorName || 'صديق جديد',
                senderAvatar: item.actorAvatar || '',
                preview: item.message,
                typeBadge: 'الآن • تم قبول الصداقة 🤝',
                primaryLabel: 'مراسلة',
                onPrimary: () => {
                  if (friendId) {
                    handleOpenIncomingChat({
                      senderId: friendId,
                      senderName: item.actorName || 'صديقك',
                      senderAvatar: item.actorAvatar || '',
                    });
                  }
                },
              });
            } else if (isRoomCreatedKind) {
              pushLiveAlertBanner({
                id: `notif-${item.id}`,
                senderId: item.actorId || currentUser.id,
                senderName: item.actorName || 'صديقك',
                senderAvatar: item.actorAvatar || '',
                preview: item.message,
                typeBadge: 'الآن • غرفة جديدة من صديق',
                primaryLabel: 'دخول الغرفة',
                onPrimary: () => {
                  const targetRoom = roomsRef.current.find((r) => r.id === item.refId);
                  if (targetRoom) {
                    handleSelectRoom(targetRoom);
                  } else {
                    toast.info('هذه الغرفة أُغلقت ولم تعد متاحة');
                  }
                },
              });
            } else if (isRoomReplyKind) {
              const targetRoomId = String(item.refId || '').split('::')[0];
              pushLiveAlertBanner({
                id: `notif-${item.id}`,
                senderId: item.actorId || currentUser.id,
                senderName: item.actorName || 'عضو شات مصر',
                senderAvatar: item.actorAvatar || '',
                preview: item.message,
                typeBadge: 'الآن • رد أو منشن في الغرفة',
                primaryLabel: 'فتح الغرفة',
                onPrimary: () => {
                  const targetRoom = roomsRef.current.find((r) => r.id === targetRoomId);
                  if (targetRoom) {
                    handleSelectRoom(targetRoom);
                  } else {
                    toast.info('هذه الغرفة أُغلقت ولم تعد متاحة');
                  }
                },
              });
            } else if (isLudoInviteKind && !alreadyAlertedViaFeed) {
              pushLiveAlertBanner({
                id: `ludo-notif-${item.refId || item.id}`,
                senderId: item.actorId || currentUser.id,
                senderName: item.actorName || 'لاعب لودو',
                senderAvatar: item.actorAvatar || '',
                preview: item.message,
                typeBadge: 'الآن • دعوة لودو 🎲',
                primaryLabel: 'انضمام',
                onPrimary: () => {
                  closeAllModals();
                  setActiveRoom(null);
                  setCurrentTab('games');
                  if (item.refId) {
                    getLudoInviteById(item.refId).then((inv) => {
                      if (inv && inv.status === 'pending') {
                        dismissedLudoInviteIdsRef.current.delete(inv.matchId);
                        setIncomingLudoInvite(inv);
                      }
                    }).catch(() => {});
                  }
                },
              });
            } else if (isPromotionKind || isBroadcastKind || isAdminNoticeKind) {
              pushLiveAlertBanner({
                id: `notif-${item.id}`,
                senderId: item.actorId || currentUser.id,
                senderName: item.actorName || 'الإدارة العامة',
                senderAvatar: item.actorAvatar || '',
                preview: item.message,
                typeBadge: isPromotionKind
                  ? 'الآن • ترقية حساب 👑'
                  : isBroadcastKind
                  ? 'الآن • تعميم إداري عام 📢'
                  : item.kind === 'admin_coins'
                  ? 'الآن • تحديث الرصيد 🪙'
                  : 'الآن • تنبيه إداري 🛡️',
                primaryLabel: item.kind === 'admin_coins' ? 'المحفظة' : 'عرض',
                onPrimary: () => {
                  if (item.kind === 'admin_coins') {
                    openWallet();
                  } else {
                    openNotifications();
                  }
                },
              });
            }

            if (typeof document !== 'undefined' && document.hidden && !alreadyAlertedViaFeed) {
              if (item.kind === 'friend_request') {
                if (!item.refId || !processedBrowserNotifFreqIdsRef.current.has(item.refId)) {
                  if (item.refId) processedBrowserNotifFreqIdsRef.current.add(item.refId);
                  triggerExternalBrowserNotification(
                    `طلب صداقة جديد من ${item.actorName || 'عضو شات مصر'}`,
                    item.message,
                    { openFriendRequests: true, requestId: item.refId },
                    () => {
                      closeAllModals();
                      setIsLudoFullWindowOpen(false);
                      setIsFriendRequestsOpen(true);
                    }
                  );
                }
              } else {
                triggerExternalBrowserNotification(
                  isFriendAcceptKind
                    ? `قبل ${item.actorName || 'صديقك'} طلب صداقتك`
                    : isLudoInviteKind
                    ? `دعوة لودو جديدة من ${item.actorName || 'عضو شات مصر'} 🎲`
                    : isPromotionKind
                    ? 'مبروك! ترقية حسابك في شات مصر'
                    : isBroadcastKind
                    ? 'تعميم عام من إدارة شات مصر'
                    : isAdminNoticeKind
                    ? 'تنبيه إداري من شات مصر'
                    : isRoomReplyKind
                    ? `رد/إشارة من ${item.actorName || 'عضو'} في الغرفة`
                    : isRoomCreatedKind
                    ? `أنشأ ${item.actorName || 'صديقك'} غرفة جديدة`
                    : isStoryPostKind
                    ? 'قصة جديدة من صديق'
                    : isForumPostKind
                    ? 'منشور جديد من صديق'
                    : isStoryInteractKind
                    ? 'إشعار جديد على قصتك'
                    : 'إشعار جديد في المنتدى',
                  item.message,
                  isFriendAcceptKind && acceptFriendId
                    ? { senderId: acceptFriendId }
                    : { openForum: isForumInteractKind || isForumPostKind },
                  isFriendAcceptKind && acceptFriendId
                    ? () => {
                        handleOpenIncomingChat({
                          senderId: acceptFriendId,
                          senderName: item.actorName || 'صديقك',
                          senderAvatar: item.actorAvatar || '',
                        });
                      }
                    : undefined
                );
              }
            }
          }
        }
      };

    const unsubGeneral = subscribeToUserNotifications(currentUser.id, (list) => {
      setGeneralNotifications(list);
      handleNewRealtimeNotifs(list);
    });
    const unsubForum = subscribeToForumNotifications(currentUser.id, (list) => {
      setForumNotifications(list);
      handleNewRealtimeNotifs(list);
    });
    const unsubStory = subscribeToStoryNotifications(currentUser.id, (list) => {
      setStoryNotifications(list);
      handleNewRealtimeNotifs(list);
    });

    return () => {
      unsubGeneral();
      unsubForum();
      unsubStory();
    };
  }, [currentUser.id, isProfileReady, pushLiveAlertBanner, reconcileEpoch]);

  // Live in-app notifications for newly published Forum posts & Stories anywhere while online
  const seenLiveForumPostIdsRef = useRef<Set<string>>(new Set());
  const forumPostsFeedInitializedRef = useRef(false);
  const seenLiveStoryIdsRef = useRef<Set<string>>(new Set());
  const storiesFeedInitializedRef = useRef(false);
  const prevForumStoriesUserIdRef = useRef<string>('');
  const forumStoriesSessionSinceMsRef = useRef<number>(0);

  useEffect(() => {
    if (!isProfileReady || !currentUser.id) return;
    if (prevForumStoriesUserIdRef.current !== currentUser.id) {
      prevForumStoriesUserIdRef.current = currentUser.id;
      seenLiveForumPostIdsRef.current.clear();
      forumPostsFeedInitializedRef.current = false;
      seenLiveStoryIdsRef.current.clear();
      storiesFeedInitializedRef.current = false;
      seenNotifContentKeysRef.current.clear();
      forumStoriesSessionSinceMsRef.current = getServerNowMs() - 6000;
    }
    const onlineSinceMs = forumStoriesSessionSinceMsRef.current || (getServerNowMs() - 6000);

    const unsubLivePosts = subscribeToForumPosts((posts: ForumPost[]) => {
      if (!forumPostsFeedInitializedRef.current) {
        posts.forEach((p) => {
          if (p?.id) seenLiveForumPostIdsRef.current.add(p.id);
        });
        forumPostsFeedInitializedRef.current = true;
        return;
      }
      for (const post of posts) {
        if (!post?.id || seenLiveForumPostIdsRef.current.has(post.id)) continue;
        seenLiveForumPostIdsRef.current.add(post.id);
        if (post.authorId === currentUser.id) continue;
        if ((post.createdAt || 0) < onlineSinceMs) continue;
        // Notify via banner/sound ONLY for friends while public forum feed remains visible to everyone
        if (!liveFriendsSetRef.current.has(post.authorId)) continue;
        const postContentKey = `forum_post::${post.authorId || ''}::${post.id}`;
        const prevPostSeenAt = seenNotifContentKeysRef.current.get(postContentKey) || 0;
        const postTs = post.createdAt || Date.now();
        if (Math.abs(postTs - prevPostSeenAt) < 30000) continue;
        seenNotifContentKeysRef.current.set(postContentKey, postTs);
        const snippet = (post.text || '').trim() || (post.imageUrl ? 'أضاف صورة جديدة في المنتدى 📸' : 'منشور جديد في المنتدى');
        sounds.playNewForumPost();
        pushLiveAlertBanner({
          id: `forum-post-${post.id}`,
          senderId: post.authorId,
          senderName: post.authorName || 'صديقك',
          senderAvatar: post.authorAvatar || '',
          preview: snippet.slice(0, 90),
          typeBadge: 'الآن • منشور جديد من صديق',
          primaryLabel: 'مشاهدة',
          onPrimary: () => {
            closeAllModals();
            setIsLudoFullWindowOpen(false);
            setActiveRoom(null);
            setCurrentTab('home');
            setPendingForumJump({
              postId: post.id,
              openSection: 'comments',
              seq: Date.now(),
            });
          },
        });
      }
    });

    const unsubLiveStories = subscribeToActiveStories((stories: StoryItem[]) => {
      if (!storiesFeedInitializedRef.current) {
        stories.forEach((s) => {
          if (s?.id) seenLiveStoryIdsRef.current.add(s.id);
        });
        storiesFeedInitializedRef.current = true;
        return;
      }
      for (const story of stories) {
        if (!story?.id || seenLiveStoryIdsRef.current.has(story.id)) continue;
        seenLiveStoryIdsRef.current.add(story.id);
        if (story.userId === currentUser.id) continue;
        if ((story.createdAt || 0) < onlineSinceMs) continue;
        // Notify via banner/sound ONLY for friends while public stories remain visible to everyone
        if (!liveFriendsSetRef.current.has(story.userId)) continue;
        const storyContentKey = `story::${story.userId || ''}::${story.id}`;
        const prevStorySeenAt = seenNotifContentKeysRef.current.get(storyContentKey) || 0;
        const storyTs = story.createdAt || Date.now();
        if (Math.abs(storyTs - prevStorySeenAt) < 30000) continue;
        seenNotifContentKeysRef.current.set(storyContentKey, storyTs);
        const previewText =
          story.mediaType === 'image'
            ? 'نشر قصة مصورة جديدة 📸'
            : (story.caption || '').trim().slice(0, 80) || 'نشر قصة جديدة ✨';
        sounds.playNewStory();
        pushLiveAlertBanner({
          id: `story-${story.id}`,
          senderId: story.userId,
          senderName: story.userName || 'صديقك',
          senderAvatar: story.userAvatar || '',
          preview: previewText,
          typeBadge: 'الآن • قصة جديدة من صديق',
          primaryLabel: 'مشاهدة',
          onPrimary: () => {
            closeAllModals();
            setIsLudoFullWindowOpen(false);
            setActiveRoom(null);
            setCurrentTab('home');
            setPendingStoryJump({
              storyId: story.id,
              openSection: 'comments',
              seq: Date.now(),
            });
          },
        });
      }
    });

    return () => {
      unsubLivePosts();
      unsubLiveStories();
    };
  }, [currentUser.id, isProfileReady, pushLiveAlertBanner, reconcileEpoch]);

  // Friend Online / Available live in-app notification ("انضم صديقك" / "متاح الآن")
  const [liveFriendsList, setLiveFriendsList] = useState<Friend[]>([]);
  const friendsListLoadedRef = useRef(false);
  const friendOnlineHydratedRef = useRef(false);
  const prevOnlineFriendIdsRef = useRef<Set<string>>(new Set());
  const friendOnlineCooldownRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    friendsListLoadedRef.current = false;
    friendOnlineHydratedRef.current = false;
    prevOnlineFriendIdsRef.current.clear();
    if (!isProfileReady || !currentUser.id) {
      setLiveFriendsList([]);
      return;
    }
    const unsubFriends = subscribeToFriendsList(currentUser.id, (loaded) => {
      friendsListLoadedRef.current = true;
      const safe = Array.isArray(loaded) ? loaded : [];
      const nextIds = new Set<string>();
      safe.forEach((f) => {
        const fid = f?.friendId || f?.id;
        if (fid && fid !== currentUser.id) nextIds.add(fid);
      });
      liveFriendsSetRef.current = nextIds;
      setLiveFriendsList(safe);
    });
    return () => {
      unsubFriends();
    };
  }, [currentUser.id, isProfileReady, reconcileEpoch]);

  useEffect(() => {
    if (!isProfileReady || !currentUser.id || !friendsListLoadedRef.current) return;

    const friendMap = new Map<string, Friend>();
    liveFriendsList.forEach((f) => {
      const fid = f?.friendId || f?.id;
      if (fid && fid !== currentUser.id) friendMap.set(fid, f);
    });

    const onlineFriendsNow = new Set<string>();
    const onlineUserLookup = new Map<string, User>();
    trulyOnlineUsers.forEach((u) => {
      if (u?.id && friendMap.has(u.id) && isUserTrulyOnline(u) && u.status !== 'offline') {
        onlineFriendsNow.add(u.id);
        onlineUserLookup.set(u.id, u);
      }
    });

    const now = Date.now();
    const isInitialHydration = !friendOnlineHydratedRef.current;
    if (isInitialHydration) {
      friendOnlineHydratedRef.current = true;
    }

    onlineFriendsNow.forEach((fid) => {
      const onlineUser = onlineUserLookup.get(fid);
      const friendRec = friendMap.get(fid);
      const lastSeenMs = onlineUser?.lastSeen ?? (friendRec as any)?.lastSeen ?? 0;
      const enteredJustNow = lastSeenMs > 0 && now - lastSeenMs <= 12000;
      if (isInitialHydration && !enteredJustNow) return;
      if (prevOnlineFriendIdsRef.current.has(fid)) return;
      const lastAlerted = friendOnlineCooldownRef.current.get(fid) || 0;
      if (now - lastAlerted < 120000) return;
      friendOnlineCooldownRef.current.set(fid, now);

      const friendName = onlineUser?.name || friendRec?.name || 'صديقك';
      const friendAvatar = onlineUser?.avatar || friendRec?.avatar || '';

      sounds.playNotificationChime();
      pushLiveAlertBanner({
        id: `friend-online-${fid}`,
        senderId: fid,
        senderName: friendName,
        senderAvatar: friendAvatar,
        preview: `انضم صديقك ${friendName} — متاح الآن للدردشة 👋`,
        typeBadge: 'الآن • صديق متصل',
        primaryLabel: 'مراسلة',
        onPrimary: () =>
          handleOpenIncomingChat({
            senderId: fid,
            senderName: friendName,
            senderAvatar: friendAvatar,
          }),
      });
    });

    prevOnlineFriendIdsRef.current = onlineFriendsNow;
  }, [isProfileReady, currentUser.id, liveFriendsList, trulyOnlineUsers, pushLiveAlertBanner, handleOpenIncomingChat]);

  const bellNotifications = React.useMemo<RealtimeUserNotification[]>(() => {
    const allowedBellKinds = new Set([
      'forum_like',
      'forum_comment',
      'forum_post',
      'forum_mention',
      'story_like',
      'story_comment',
      'story',
      'story_view',
      'story_follow',
      'room_created',
      'room_reply',
      'friend_request',
      'friend_accept',
      'ludo_invite',
      'promotion',
      'broadcast',
      'admin_notice',
      'admin_mute',
      'admin_ban',
      'admin_kick',
      'admin_coins',
    ]);
    return realtimeNotifications.filter((n) => n && allowedBellKinds.has(String(n.kind || '')));
  }, [realtimeNotifications]);

  const unreadNotificationsCount = React.useMemo(
    () => bellNotifications.filter((n) => !n.isRead).length,
    [bellNotifications]
  );
  const unreadNotificationsCountRef = useRef<number>(0);
  unreadNotificationsCountRef.current = unreadNotificationsCount;

  const unreadForumNotificationsCount = React.useMemo(
    () =>
      bellNotifications.filter(
        (n) =>
          !n.isRead &&
          (n.kind === 'forum_like' || n.kind === 'forum_comment' || n.kind === 'forum_post' || n.kind === 'forum_mention')
      ).length,
    [bellNotifications]
  );

  const unreadStoryNotificationsCount = React.useMemo(
    () =>
      bellNotifications.filter(
        (n) =>
          !n.isRead &&
          (n.kind === 'story_like' ||
            n.kind === 'story_comment' ||
            n.kind === 'story' ||
            n.kind === 'story_view' ||
            n.kind === 'story_follow')
      ).length,
    [bellNotifications]
  );

  // Load older room messages upward (50 per page via pure onSnapshot limit expansion)
  const handleLoadOlderRoomMessages = useCallback(async (): Promise<number> => {
    if (!activeRoom?.id || isLoadingOlderRoomMsgs || noMoreOlderRoomMsgsRef.current) return 0;
    prevRoomMsgCountBeforeExpandRef.current = activeRoomMessagesRef.current.length;
    setIsLoadingOlderRoomMsgs(true);
    return new Promise<number>((resolve) => {
      const wrappedResolve = (added: number) => {
        clearTimeout(timeout);
        resolve(added);
      };
      const timeout = setTimeout(() => {
        if (pendingRoomOlderResolveRef.current === wrappedResolve) {
          pendingRoomOlderResolveRef.current = null;
          setIsLoadingOlderRoomMsgs(false);
          resolve(0);
        }
      }, 6000);
      pendingRoomOlderResolveRef.current = wrappedResolve;
      setRoomMsgLimit((prev) => prev + 50);
    });
  }, [activeRoom?.id, isLoadingOlderRoomMsgs]);

  // Dedicated real-time Firestore onSnapshot listener for active room messages (orderBy createdAt desc, limit(100+), reverse())
  useEffect(() => {
    if (!activeRoom?.id) {
      prevRoomIdForLimitRef.current = null;
      noMoreOlderRoomMsgsRef.current = false;
      if (pendingRoomOlderResolveRef.current) {
        pendingRoomOlderResolveRef.current(0);
        pendingRoomOlderResolveRef.current = null;
      }
      setActiveRoomMessages([]);
      setRoomMsgLimit(100);
      setHasMoreRoomMessages(false);
      setIsLoadingOlderRoomMsgs(false);
      return;
    }

    const roomId = activeRoom.id;
    if (prevRoomIdForLimitRef.current !== roomId) {
      prevRoomIdForLimitRef.current = roomId;
      noMoreOlderRoomMsgsRef.current = false;
      if (pendingRoomOlderResolveRef.current) {
        pendingRoomOlderResolveRef.current(0);
        pendingRoomOlderResolveRef.current = null;
      }
      setActiveRoomMessages([]);
      setHasMoreRoomMessages(false);
      setIsLoadingOlderRoomMsgs(false);
      if (roomMsgLimit !== 100) {
        setRoomMsgLimit(100);
        return;
      }
    }

    const activeLimit = roomMsgLimit;
    let prevFirebaseMsgs = new Map<string, number>();

    const unsubFirebase = subscribeToRoomMessages(
      roomId,
      (msgs, meta) => {
        const incomingList = Array.isArray(msgs) ? msgs : [];
        if (meta?.fromFirestore && !meta.fromCache) {
          if (incomingList.length < activeLimit) {
            noMoreOlderRoomMsgsRef.current = true;
            setHasMoreRoomMessages(false);
          } else if (!noMoreOlderRoomMsgsRef.current) {
            setHasMoreRoomMessages(true);
          }
        } else if (incomingList.length >= activeLimit && !noMoreOlderRoomMsgsRef.current) {
          setHasMoreRoomMessages(true);
        }

        const nextFirebaseMsgs = new Map<string, number>();
        let minIncomingTs = Infinity;
        incomingList.forEach((m) => {
          const ts = typeof m.timestamp === 'number' ? m.timestamp : 0;
          nextFirebaseMsgs.set(m.id, ts);
          if (ts > 0 && ts < minIncomingTs) minIncomingTs = ts;
        });
        const deletedFromFirebase = new Set<string>();
        prevFirebaseMsgs.forEach((oldTs, oldId) => {
          if (!nextFirebaseMsgs.has(oldId)) {
            if (incomingList.length < activeLimit || oldTs >= minIncomingTs) {
              deletedFromFirebase.add(oldId);
            }
          }
        });
        prevFirebaseMsgs = nextFirebaseMsgs;

        setActiveRoomMessages((prev) => {
          const filteredPrev =
            deletedFromFirebase.size > 0
              ? prev.filter((m) => !deletedFromFirebase.has(m.id))
              : prev;
          return mergeRoomMessageList(filteredPrev, incomingList);
        });

        if (meta?.fromFirestore && !meta.fromCache && pendingRoomOlderResolveRef.current) {
          const resolvePending = pendingRoomOlderResolveRef.current;
          pendingRoomOlderResolveRef.current = null;
          setIsLoadingOlderRoomMsgs(false);
          const added = Math.max(0, incomingList.length - prevRoomMsgCountBeforeExpandRef.current);
          resolvePending(added);
        }
      },
      activeLimit
    );

    return () => {
      unsubFirebase();
    };
  }, [activeRoom?.id, roomMsgLimit, reconcileEpoch]);

  // Real-time Firestore unread counters per public room using persisted read cursors
  const publicRoomIdsKey = useMemo(
    () =>
      rooms
        .filter((r) => r && r.id && !r.isPrivate && !r.isClosed)
        .map((r) => r.id)
        .sort()
        .join('|'),
    [rooms]
  );

  useEffect(() => {
    if (!isProfileReady || !currentUser.id || !publicRoomIdsKey) {
      setPublicRoomUnreadCounts({});
      return;
    }
    const roomIds = publicRoomIdsKey.split('|').filter(Boolean);
    const unsub = subscribeToPublicRoomsUnreadCounts(
      currentUser.id,
      roomIds,
      activeRoom?.id || null,
      (counts) => {
        setPublicRoomUnreadCounts(counts);
      }
    );
    return () => {
      unsub();
    };
  }, [isProfileReady, currentUser.id, publicRoomIdsKey, activeRoom?.id]);

  // Keep Firestore room read cursor updated while viewing an active room (not while hidden/locked)
  useEffect(() => {
    if (!isProfileReady || !currentUser.id || !activeRoom?.id) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const latestMsg = activeRoomMessages.length > 0 ? activeRoomMessages[activeRoomMessages.length - 1] : null;
    const latestTs = latestMsg
      ? resolveTimestampMs(latestMsg.createdAt || latestMsg.timestamp) || Date.now()
      : Date.now();
    const markKey = `${activeRoom.id}:${latestMsg?.id || 'empty'}:${latestTs}`;
    if (lastMarkedRoomReadKeyRef.current === markKey) return;
    lastMarkedRoomReadKeyRef.current = markKey;
    void markRoomAsReadInDB(currentUser.id, activeRoom.id, latestTs, latestMsg?.id);
  }, [isProfileReady, currentUser.id, activeRoom?.id, activeRoomMessages, reconcileEpoch]);

  // Send one public join notification through the real-time message flow (ranked banner vs plain notice handled at render)
  const lastAnnouncedJoinedRoomRef = useRef<string | null>(null);
  useEffect(() => {
    const roomId = activeRoom?.id;
    if (!roomId) {
      lastAnnouncedJoinedRoomRef.current = null;
      return;
    }
    if (!isProfileReady || !currentUserRef.current?.id) return;
    if (lastAnnouncedJoinedRoomRef.current === roomId) return;
    lastAnnouncedJoinedRoomRef.current = roomId;

    const joinName = (currentUserRef.current.name || 'عضو').trim();
    if (!joinName) return;

    void handleSendMessage({
      type: 'join',
      content: `انضم ${joinName} إلى الشات`,
      text: `انضم ${joinName} إلى الشات`,
    });
  }, [activeRoom?.id, isProfileReady]);

  // Real-Time Room WebSocket & RTDB presence synchronization for active room
  useEffect(() => {
    if (!activeRoom) {
      return;
    }

    // Join room on real-time server
    realtimeSocket.joinRoom(activeRoom.id, currentUser, Boolean(activeRoom.isPrivate));

    let fsRoomOccupants: User[] = [];
    let wsRoomOccupants: User[] = [];

    const syncRoomPresence = () => {
      const me = currentUserRef.current;
      const nowTs = getServerNowMs();
      const mergedMap = new Map<string, User>();
      if (me?.id) {
        mergedMap.set(me.id, { ...me, currentRoom: activeRoom.id, isOnline: true, lastSeen: nowTs });
      }
      wsRoomOccupants.forEach((u) => {
        if (u && u.id && u.isOnline !== false) {
          const seenMs = resolveTimestampMs(u.lastSeen ?? (u as any).joinedAt) || nowTs;
          mergedMap.set(u.id, { ...mergedMap.get(u.id), ...u, isOnline: true, lastSeen: seenMs });
        }
      });
      fsRoomOccupants.forEach((u) => {
        if (u && u.id) {
          mergedMap.set(u.id, { ...mergedMap.get(u.id), ...u, isOnline: true });
        }
      });
      const merged = Array.from(mergedMap.values());
      const count = merged.length;
      setRoomActiveUsers((prev) => (areUserListsEqual(prev, merged) ? prev : merged));
      setRoomActiveCount((prev) => (prev === count ? prev : count));
      setRooms((prev) => {
        let changed = false;
        const next = prev.map((r) => {
          if (r.id === activeRoom.id && r.activeUsers !== count) {
            changed = true;
            return { ...r, activeUsers: count };
          }
          return r;
        });
        return changed ? next : prev;
      });
    };

    // Subscribe to both RTDB room presence and WebSocket room presence
    const unsubRoomFirestorePresence = subscribeToRoomPresence(activeRoom.id, currentUser, (_fsCount, fsOccupants) => {
      fsRoomOccupants = Array.isArray(fsOccupants) ? fsOccupants : [];
      syncRoomPresence();
    });
    const unsubRoomWsPresence = realtimeSocket.subscribeToPresence(activeRoom.id, (_wsCount, wsUsers) => {
      wsRoomOccupants = Array.isArray(wsUsers) ? (wsUsers as unknown as User[]) : [];
      syncRoomPresence();
    });

    // Subscribe to server-side messages & history
    const unsubMessages = realtimeSocket.subscribeToRoom(
      activeRoom.id,
      (newMsg) => {
        setActiveRoomMessages(prev => mergeRoomMessageList(prev, [newMsg]));
        if (
          newMsg.type === 'gift' &&
          newMsg.gift &&
          newMsg.senderId !== currentUser.id
        ) {
          let giftNotifsEnabled = currentUser.notificationPrefs?.gifts !== false;
          try {
            const prefsRaw = localStorage.getItem(`user_notification_prefs_${currentUser.id}`);
            if (prefsRaw) giftNotifsEnabled = JSON.parse(prefsRaw).gifts !== false;
          } catch {}
          if (giftNotifsEnabled) {
            toast.gift(`${newMsg.gift.icon || '🎁'} هدية فاخرة في الغرفة!`, {
              id: `room_gift_${newMsg.id}`,
              description: `أهدى ${newMsg.senderName} ${newMsg.gift.name} إلى ${newMsg.gift.recipientName}`
            });
          }
        }
      },
      (history) => {
        if (history && history.length > 0) {
          setActiveRoomMessages(prev => mergeRoomMessageList(prev, history));
        }
      }
    );

    // Subscribe to real-time WebSocket message reactions & read status updates
    const unsubReactions = realtimeSocket.subscribeToMessageReactions(
      activeRoom.id,
      ({ messageId, reactions, userReactions, reactionUsers }) => {
        setActiveRoomMessages(prev =>
          prev.map(m =>
            m.id === messageId
              ? { ...m, reactions, userReactions, reactionUsers }
              : m
          )
        );
      }
    );

    const unsubRead = realtimeSocket.subscribeToRoomMessagesRead(
      activeRoom.id,
      (messageIds) => {
        if (!messageIds || messageIds.length === 0) return;
        const idSet = new Set(messageIds);
        setActiveRoomMessages(prev =>
          prev.map(m => (idSet.has(m.id) ? { ...m, status: 'read' } : m))
        );
      }
    );

    // Listen to instant WebSocket message deletions & room purge events
    const unsubDeleted = realtimeSocket.subscribeToRoomMessageDeleted(activeRoom.id, (deletedMessageId) => {
      setActiveRoomMessages(prev => prev.filter(m => m.id !== deletedMessageId));
    });

    const unsubPurged = realtimeSocket.subscribeToRoomPurged(activeRoom.id, () => {
      setActiveRoomMessages([]);
    });

    return () => {
      realtimeSocket.leaveRoom(activeRoom.id, currentUser.id);
      unsubRoomFirestorePresence();
      unsubRoomWsPresence();
      unsubMessages();
      unsubReactions();
      unsubRead();
      unsubDeleted();
      unsubPurged();
    };
  }, [activeRoom?.id, currentUser.id]);

  // Listen for incoming consent requests (Audio Call / Video Call / Send Image)
  useEffect(() => {
    if (!isProfileReady || !currentUser.id) return;
    const unsub = subscribeToIncomingConsentRequests(currentUser.id, (req) => {
      sounds.playMessageReceived();
      setIncomingConsentRequest(req);
    });
    return () => unsub();
  }, [currentUser.id, isProfileReady]);

  // Subscribe to Admin Global Animated Ticker (real-time + offline recovery + sound & live alert)
  useEffect(() => {
    if (!isProfileReady) return;
    let isTickerBaseline = true;
    let hadActiveTicker = false;
    const unsubTicker = subscribeToAdminTicker((ticker) => {
      setActiveAdminTicker(ticker);
      if (ticker && ticker.active && ticker.text) {
        hadActiveTicker = true;
        const tickerKey = `${ticker.id}::${ticker.text}`;
        if (tickerKey !== seenTickerIdRef.current) {
          const isNewAfterMount = !isTickerBaseline || Date.now() - (ticker.createdAt || 0) < 25000;
          seenTickerIdRef.current = tickerKey;
          setDismissedTickerId(null);
          if (isNewAfterMount) {
            sounds.playBroadcast();
            pushLiveAlertBanner({
              id: `admin-ticker-${ticker.id}`,
              senderId: currentUserRef.current.id,
              senderName: ticker.senderName || 'الإدارة العامة',
              senderAvatar: '',
              preview: ticker.text,
              typeBadge:
                ticker.category === 'promotion'
                  ? 'الآن • إعلان ترقية وعروض ✨'
                  : ticker.category === 'alert'
                  ? 'الآن • تنبيه إداري هام 🚨'
                  : 'الآن • شريط إخباري إداري 📢',
              primaryLabel: 'حسناً',
              onPrimary: () => setDismissedTickerId(ticker.id),
            });
            if (typeof document !== 'undefined' && document.hidden) {
              triggerExternalBrowserNotification(
                `📢 ${ticker.senderName || 'إدارة شات مصر'}`,
                ticker.text,
                {},
                () => {}
              );
            }
          }
        }
      } else if (!ticker && hadActiveTicker && !isTickerBaseline) {
        hadActiveTicker = false;
        seenTickerIdRef.current = null;
        sounds.playBroadcast();
        pushLiveAlertBanner({
          id: `admin-ticker-stop-${Date.now()}`,
          senderId: currentUserRef.current.id,
          senderName: 'الإدارة العامة',
          senderAvatar: '',
          preview: 'تم إيقاف الشريط الإخباري الإداري',
          typeBadge: 'الآن • تحديث الإدارة ⏹️',
          primaryLabel: 'إغلاق',
          onPrimary: () => {},
        });
      }
      isTickerBaseline = false;
    });
    return () => unsubTicker();
  }, [isProfileReady, pushLiveAlertBanner]);

  // Client-side auto-hide when Admin Ticker expires
  useEffect(() => {
    if (!activeAdminTicker?.expiresAt) return;
    const delay = Math.max(0, activeAdminTicker.expiresAt - getServerNowMs());
    if (delay === 0) {
      setActiveAdminTicker(null);
      return;
    }
    const timer = setTimeout(() => setActiveAdminTicker(null), Math.min(delay + 250, 2147483647));
    return () => clearTimeout(timer);
  }, [activeAdminTicker]);

  // Global Luxury Gift Celebration listener across ALL online users (all rooms, home, private chats, games)
  useEffect(() => {
    if (!isProfileReady) return;
    const unsubGlobalGifts = realtimeSocket.subscribeToGlobalGiftBroadcasts((giftData) => {
      if (!giftData?.gift) return;
      const dedupKey = `${giftData.gift.id || giftData.gift.name}_${giftData.senderName}_${giftData.recipientName}_${Math.floor((giftData.timestamp || Date.now()) / 2500)}`;
      if (processedGlobalGiftKeysRef.current.has(dedupKey)) return;
      processedGlobalGiftKeysRef.current.add(dedupKey);
      if (processedGlobalGiftKeysRef.current.size > 120) {
        const first = processedGlobalGiftKeysRef.current.values().next().value;
        if (first) processedGlobalGiftKeysRef.current.delete(first);
      }
      if (giftData.senderName === currentUserRef.current.name) return;
      setActiveFullscreenGift({
        gift: giftData.gift,
        senderName: giftData.senderName || 'عضو',
        recipientName: giftData.recipientName || 'شات مصر',
        replayKey: Date.now() + Math.random(),
      });
      sounds.playGiftFanfare();
    });
    return () => unsubGlobalGifts();
  }, [isProfileReady]);

  // Listen for real-time WebSocket Luxury & Interactive Fullscreen Gift broadcasts in active room
  useEffect(() => {
    if (!activeRoom?.id) return;
    const unsub = realtimeSocket.subscribeToLuxuryGiftBroadcasts(activeRoom.id, (giftData) => {
      if (!giftData?.gift) return;
      if (giftData.senderId === currentUserRef.current.id) return;
      const dedupKey = `${giftData.gift.id || giftData.gift.name}_${giftData.senderName}_${giftData.recipientName}_${Math.floor(Date.now() / 2500)}`;
      if (processedGlobalGiftKeysRef.current.has(dedupKey)) return;
      processedGlobalGiftKeysRef.current.add(dedupKey);
      setActiveFullscreenGift({
        gift: giftData.gift,
        senderName: giftData.senderName || 'عضو',
        recipientName: giftData.recipientName || activeRoom.title,
        replayKey: Date.now() + Math.random(),
      });
      sounds.playGiftFanfare();
    });
    return () => unsub();
  }, [activeRoom?.id]);

  // Realtime Broadcast Listener (Gifts, Room deletion)
  useEffect(() => {
    const channel = new BroadcastChannel('arab_egypt_chat_bus');
    channel.onmessage = (event) => {
      const { type, payload } = event.data || {};
      if (type === 'LUXURY_GIFT') {
        const { gift, senderName, recipientName } = payload;
        setActiveFullscreenGift({ gift, senderName, recipientName, replayKey: Date.now() + Math.random() });
        sounds.playGiftFanfare();
        let giftNotifsEnabled = currentUser.notificationPrefs?.gifts !== false;
        try {
          const prefsRaw = localStorage.getItem(`user_notification_prefs_${currentUser.id}`);
          if (prefsRaw) giftNotifsEnabled = JSON.parse(prefsRaw).gifts !== false;
        } catch {}
        if (giftNotifsEnabled && gift) {
          toast.gift(`${gift.icon || '🎁'} هدية فاخرة: ${gift.name}`, {
            id: `luxury_gift_${gift.id}_${senderName}_${recipientName}`,
            description: `أرسل ${senderName} هذه الهدية إلى ${recipientName}`
          });
        }
      } else if (type === 'PRIVATE_ROOM_DELETED') {
        const delRoomId = payload?.roomId;
        if (delRoomId) {
          setRooms(prev => prev.filter(r => r.id !== delRoomId));
          if (activeRoom?.id === delRoomId) {
            setActiveRoom(null);
          }
        }
      }
    };
    return () => channel.close();
  }, [activeRoom?.id]);

  // Send Message: Allows smooth consecutive messages without button freeze or artificial delays
  const handleSendMessage = async (msgData: Partial<Message>) => {
    if (!activeRoom) return;

    if (isUserBannedNow(currentUser)) {
      const reasonText = currentUser.banReason ? ` (${currentUser.banReason})` : '';
      showAppNotice(`عفواً، حسابك محظور من قِبل الإدارة ولا يمكنك إرسال الرسائل${reasonText} 🚫`, 'error');
      return;
    }

    if (msgData.type !== 'join' && currentUser.isMuted) {
      showAppNotice('عفواً، تم كتمك بواسطة الإدارة ولا يمكنك المشاركة بالكتابة حالياً 🔇', 'warn');
      return;
    }

    const content = (msgData.content || msgData.text || '').trim();
    if (!content && !msgData.audioUrl && !msgData.gift && !msgData.mediaUrl && !msgData.imageUrl && msgData.type !== 'sticker') return;

    try {
      if (msgData.type !== 'join') {
        sounds.playMessageSent();
      }
      const generatedId = msgData.id || `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const tempId = msgData.tempId || msgData.clientId || generatedId;
      const newMsg: Message = {
        id: generatedId,
        tempId,
        clientId: tempId,
        roomId: activeRoom.id,
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        senderRole: currentUser.role,
        senderVipBadge: currentUser.vipBadge,
        badges: currentUser.badges || ['عضو نشط'],
        type: msgData.type || 'text',
        isPrivate: !!msgData.isPrivate,
        recipientId: msgData.recipientId,
        content: content,
        text: content,
        gift: msgData.gift,
        replyTo: msgData.replyTo,
        audioDuration: msgData.audioDuration,
        audioUrl: msgData.audioUrl,
        voiceUrl: msgData.voiceUrl,
        mediaUrl: msgData.mediaUrl || msgData.imageUrl,
        imageUrl: msgData.imageUrl || msgData.mediaUrl,
        mediaType: msgData.mediaType,
        stickerId: msgData.stickerId,
        stickerEmoji: msgData.stickerEmoji,
        stickerLabel: msgData.stickerLabel,
        stickerAnimation: msgData.stickerAnimation,
        stickerUrl: msgData.stickerUrl,
        isHighlighted: msgData.isHighlighted ? true : undefined,
        highlightColor: msgData.isHighlighted ? msgData.highlightColor : undefined,
        reactions: {},
        userReactions: {},
        reactionUsers: {},
        createdAt: Date.now(),
        timestamp: Date.now(),
        // A message is pending until Firebase confirms a durable remote write.
        status: msgData.status || 'pending'
      };

      // Optimistically add to active messages so sender immediately sees their message
      setActiveRoomMessages(prev => {
        if (prev.some(m => m.id === newMsg.id || (m.tempId && m.tempId === newMsg.tempId))) return prev;
        return [...prev, newMsg];
      });

      // Optimistically update room card lastMessage preview on Home screen
      if (newMsg.type !== 'system_welcome' && newMsg.type !== 'join' && !newMsg.isPrivate) {
        const previewSummary =
          newMsg.type === 'gift' && newMsg.gift?.name
            ? `🎁 أرسل ${newMsg.gift.name}`
            : newMsg.type === 'voice'
            ? '🎤 رسالة صوتية'
            : newMsg.type === 'image'
            ? '📷 صورة'
            : newMsg.type === 'video'
            ? '🎬 فيديو'
            : newMsg.type === 'sticker'
            ? `${newMsg.stickerEmoji || ''} ${newMsg.stickerLabel || 'ملصق'}`.trim()
            : content;
        if (previewSummary) {
          const lastSummary = {
            senderName: currentUser.name,
            content: previewSummary.slice(0, 120),
            type: newMsg.type,
            timestamp: newMsg.timestamp
          };
          setRooms(prev => prev.map(r => (r.id === activeRoom.id ? { ...r, lastMessage: lastSummary } : r)));
        }
      }

      // 1. Broadcast via WebSocket directly to ALL other connected devices in real time
      realtimeSocket.sendMessage(activeRoom.id, newMsg);

      // 2. Also send to Firebase Firestore and keep accurate sent/failed state
      sendFirestoreMessage(activeRoom.id, newMsg)
        .then(() => {
          setActiveRoomMessages(prev =>
            prev.map(m => (m.id === newMsg.id && (m.status === 'pending' || m.status === 'pending_offline') ? { ...m, status: 'sent' } : m))
          );
        })
        .catch(err => {
          console.warn("Firestore room message write notice:", err);
          setActiveRoomMessages(prev =>
            prev.map(m => (m.id === newMsg.id ? { ...m, status: 'failed' } : m))
          );
        });

      // 2.5. Real-time notifications for room replies & @mentions
      if (newMsg.type !== 'join' && !newMsg.isPrivate) {
        const notifiedIds = new Set<string>([currentUser.id]);
        if (newMsg.replyTo?.senderId && newMsg.replyTo.senderId !== currentUser.id) {
          notifiedIds.add(newMsg.replyTo.senderId);
          notifyRoomMessageReply({
            targetUserId: newMsg.replyTo.senderId,
            actor: currentUser,
            roomId: activeRoom.id,
            roomTitle: activeRoom.title,
            messageId: newMsg.id,
            replyText: content,
          }).catch(() => {});
        }
        if (content.includes('@')) {
          const lowerContent = content.toLowerCase();
          const candidatePool = [
            ...roomActiveUsers,
            ...globalOnlineUsersRef.current,
            ...allRegisteredUsersRef.current,
          ];
          const mentionTargets: User[] = [];
          const seenMentionIds = new Set<string>();
          for (const candidate of candidatePool) {
            if (!candidate?.id || notifiedIds.has(candidate.id) || seenMentionIds.has(candidate.id)) continue;
            const cName = (candidate.name || '').trim().toLowerCase();
            const cUser = (candidate.username || '').trim().toLowerCase();
            if (
              (cName && cName.length >= 2 && lowerContent.includes(`@${cName}`)) ||
              (cUser && cUser.length >= 2 && lowerContent.includes(`@${cUser}`))
            ) {
              seenMentionIds.add(candidate.id);
              notifiedIds.add(candidate.id);
              mentionTargets.push(candidate);
              if (mentionTargets.length >= 5) break;
            }
          }
          const snippet = content.slice(0, 70);
          mentionTargets.forEach((target) => {
            sendUserRealtimeNotification({
              targetUserId: target.id,
              actorId: currentUser.id,
              actorName: currentUser.name || 'عضو شات مصر',
              actorAvatar: currentUser.avatar || '',
              kind: 'room_reply',
              message: snippet
                ? `أشار إليك ${currentUser.name} في ${activeRoom.title}: "${snippet}"`
                : `أشار إليك ${currentUser.name} في ${activeRoom.title}`,
              refId: `${activeRoom.id}::${newMsg.id}`,
            }).catch(() => {});
          });
        }
      }

      // 3. Track Daily Mission, Shared Room Daily Mission, and XP progress
      if (newMsg.type !== 'join') {
        updateMissionProgress('send_5_messages', 1);
        contributeToSharedRoomMission('messages', currentUser.id, 1).catch(() => {});
        grantUserXp(currentUser.id, 5).catch(() => {});

        // Award "عضو نشط" badge if not yet granted
        if (!currentUser.badges?.includes('عضو نشط')) {
          const updated = await awardBadgeToUser(currentUser.id, 'عضو نشط');
          const updatedUser = { ...currentUser, badges: updated };
          setCurrentUser(updatedUser);
          realtimeSocket.updateProfile(updatedUser);
          syncUserProfileToFirebase(updatedUser).catch((error) => console.warn('Profile sync failed:', error));
        }
      }
    } catch (e) {
      console.warn("Send message error:", e);
    }
  };

  // Send Luxury Gift Handler (Admin/Owner bypass + recipient stats + global online celebration + guest/starter gate)
  const handleSendGift = async (gift: GiftItem, recipientName: string, recipientId?: string) => {
    const me = currentUserRef.current;
    const isOwner = isUserAdminOrOwner(me);

    if (!isOwner) {
      if (isGuestUser(me)) {
        setIsGiftModalOpen(false);
        setMembershipGateModal({
          kind: 'guest_login',
          title: 'سجل الدخول لشراء عضوية',
          subtitle: 'لإرسال الهدايا والاستفادة من العضويات والرتب، سجّل دخولك أولاً بحساب Google.',
        });
        return;
      }
      const isPaidRank = !['guest', 'member', ''].includes(String(me.role || ''));
      if (!isPaidRank && gift.cost > 0) {
        const alreadyUsed = await checkFreeTrialUsed(me.id, deviceId, `send_gift_${gift.id}`);
        if (alreadyUsed) {
          setIsGiftModalOpen(false);
          setMembershipGateModal({
            kind: 'buy_vip',
            title: 'اشترى عضوية للاستفادة من الميزات',
            subtitle: 'استخدمت تجربتك المجانية الأولى لهذه الميزة. اشترك في إحدى الرتب لمواصلة إرسال الهدايا والمزايا الكاملة.',
          });
          return;
        }
        await consumeFreeTrial(me.id, deviceId, `send_gift_${gift.id}`);
        toast.info('✨ تم استخدام تجربتك المجانية الأولى لهذه الميزة!');
      }
    }

    // Bypass coin requirement and recharge modal if Owner or Admin
    if (!isOwner && currentUser.coins < gift.cost) {
      showAppNotice(`عفواً، رصيد الكوينز غير كافٍ! تحتاج إلى ${gift.cost} كوينز لإرسال هذه الهدية.`, 'warn');
      setIsGiftModalOpen(false);
      setIsWalletOpen(true);
      return;
    }

    // Deduct coins only if not admin/owner
    const newCoins = isOwner ? currentUser.coins : Math.max(0, currentUser.coins - gift.cost);
    const updatedUser: User = {
      ...currentUser,
      coins: newCoins,
      level: currentUser.level + 1,
      totalGiftsSent: (currentUser.totalGiftsSent || 0) + 1,
      badges: currentUser.badges?.includes('أكثر الهدايا') ? currentUser.badges : [...(currentUser.badges || []), 'أكثر الهدايا']
    };
    setCurrentUser(updatedUser);
    syncUserProfileToFirebase(updatedUser).catch((error) => console.warn('Profile sync failed:', error));

    const resolvedRecipientId = recipientId || activeRoom?.hostId || activeRoom?.ownerId;
    distributeGiftCoinsAtomic({
      senderId: currentUser.id,
      senderName: currentUser.name,
      recipientId: resolvedRecipientId,
      recipientName,
      giftCost: gift.cost,
      giftName: gift.name,
      isFreeTrialOrOwner: isOwner,
    }).catch(() => {});

    // Track Daily Mission: "إرسال هدية مميزة"
    updateMissionProgress('send_gift', 1);

    // Save Top Gifter badge
    awardBadgeToUser(currentUser.id, 'أكثر الهدايا');

    // Trigger Fullscreen Animation locally
    setActiveFullscreenGift({
      gift,
      senderName: currentUser.name,
      recipientName,
      replayKey: Date.now() + Math.random(),
    });
    sounds.playGiftFanfare();
    toast.gift(`تم إرسال هدية ${gift.name} إلى ${recipientName} بنجاح! ${gift.icon}`, {
      description: `خصم ${isOwner ? 0 : gift.cost} كوينز من رصيدك`
    });

    // Broadcast globally to ALL online users across all rooms/screens + active room
    realtimeSocket.sendGlobalGiftBroadcast({
      gift,
      senderName: currentUser.name,
      recipientName,
      roomId: activeRoom?.id || null,
    });
    if (activeRoom) {
      realtimeSocket.sendLuxuryGiftBroadcast(activeRoom.id, {
        gift,
        senderId: currentUser.id,
        senderName: currentUser.name,
        recipientName,
        recipientId,
      });
    }
    try {
      const channel = new BroadcastChannel('arab_egypt_chat_bus');
      channel.postMessage({
        type: 'LUXURY_GIFT',
        payload: { gift, senderName: currentUser.name, recipientName },
      });
      channel.close();
    } catch {}

    // Save gift message to Firestore if inside a room
    if (activeRoom) {
      await sendFirestoreMessage(activeRoom.id, {
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        senderRole: currentUser.role,
        senderVipBadge: currentUser.vipBadge,
        badges: updatedUser.badges,
        type: 'gift',
        content: `أرسل هدية ${gift.name} إلى ${recipientName} بقيمة ${gift.cost} كوينز!`,
        gift: {
          giftId: gift.id,
          name: gift.name,
          icon: gift.icon,
          cost: gift.cost,
          recipientName,
        }
      });
    }
  };

  // Modal Hygiene: Close all Modals, Overlays, and Radio Player on screen navigation
  const closeAllModals = useCallback(() => {
    setIsAdminOpen(false);
    setIsWalletOpen(false);
    setIsVipOpen(false);
    setIsGiftModalOpen(false);
    setGiftRecipientUser(null);
    setIsCreateRoomOpen(false);
    setIsNotificationsOpen(false);
    setIsOnlineUsersOpen(false);
    setIsAllMembersOpen(false);
    setIsPrivateChatDrawerOpen(false);
    setIsRadioModalOpen(false);
    setSelectedProfileUser(null);
    setIsLeaderboardOpen(false);
    setIsPhoneAuthOpen(false);
    setIsPrivatePromptOpen(false);
    setPrivatePromptRoom(null);
    setIsDailyMissionsOpen(false);
    setIsFriendRequestsOpen(false);
    setIsSettingsOpen(false);
    setIsWallpapersModalOpen(false);
    setIsLogoutModalOpen(false);
    setIsLudoFullWindowOpen(false);
  }, []);

  // Enter Room Handler with Ban Check, Room Lock & Private Room Protection
  const handleSelectRoom = useCallback((room: Room) => {
    const me = currentUserRef.current;
    if (isUserBannedNow(me)) {
      toast.error('🚫 حسابك محظور حالياً', {
        description: me.banReason || 'لا يمكنك دخول الغرف العامة أثناء سريان الحظر.',
      });
      return;
    }
    const canManageRoom =
      isUserAdminOrOwner(me) ||
      room.ownerId === me.id ||
      room.hostId === me.id ||
      (room.moderators || []).includes(me.id);

    if (room.isLocked && !canManageRoom) {
      toast.security('🔒 هذه الغرفة مقفلة حالياً', {
        description: `قام مديرو "${room.title}" بقفل الغرفة مؤقتاً، ولا يمكن دخول أعضاء جدد الآن.`,
      });
      return;
    }

    if (room.isPrivate) {
      const isAllowed = 
        room.ownerId === me.id ||
        room.hostId === me.id ||
        (room.allowedUserIds || []).includes(me.id) ||
        isUserAdminOrOwner(me);

      if (!isAllowed) {
        setPrivatePromptRoom(room);
        setIsPrivatePromptOpen(true);
        return;
      }
    }

    closeAllModals();
    setActiveRoom(room);
    setPublicRoomUnreadCounts((prev) => (prev[room.id] ? { ...prev, [room.id]: 0 } : prev));
    void markRoomAsReadInDB(me.id, room.id);

    // Track Daily Mission: "دخول مجلس صوتي"
    if (room.type === 'voice' || room.roomType === 'voice' || room.isVoiceActive) {
      updateMissionProgress('join_voice_room', 1);
    }
  }, [closeAllModals]);

  // Direct Avatar Photo Upload Callback with immediate Firebase & WebSocket propagation across the whole app
  const handleAvatarChanged = useCallback((newAvatarUrl: string) => {
    const me = currentUserRef.current;
    const updated: User = {
      ...me,
      avatar: newAvatarUrl,
      hasCustomAvatar: true,
    };
    setCurrentUser(updated);
    saveCompactUserToStorage(updated);
    applyUserPatchGlobally(me.id, { avatar: newAvatarUrl, hasCustomAvatar: true });
    realtimeSocket.updateAvatar(me.id, newAvatarUrl);
    propagateUserIdentityAcrossApp(updated).catch(() => {});
    toast.success('تم تحديث صورتك الشخصية بنجاح 📸');

    // Track Daily Mission: "تحديث الصورة والملف الشخصي"
    updateMissionProgress('update_profile', 1);
  }, [applyUserPatchGlobally]);

  // Gate helper for paid / rank features: non-Google guests -> Google prompt, Google non-VIP -> 1-time starter perk then VIP upsell
  const starterGateBusyRef = useRef(false);
  const runWithStarterOrMemberGate = useCallback(
    async (featureKey: string, onProceed: () => void) => {
      const me = currentUserRef.current;
      if (isUserAdminOrOwner(me)) {
        onProceed();
        return;
      }
      if (isGuestUser(me)) {
        setMembershipGateModal({
          kind: 'guest_login',
          title: 'سجل الدخول لشراء عضوية',
          subtitle: 'لتفعيل العضويات، إنشاء الغرف والميزات المتقدمة، سجّل دخولك أولاً بحساب Google.',
        });
        return;
      }
      const isPaidRank = !['guest', 'member', ''].includes(String(me.role || ''));
      if (isPaidRank) {
        onProceed();
        return;
      }
      if (starterGateBusyRef.current) return;
      starterGateBusyRef.current = true;
      try {
        const used = await checkFreeTrialUsed(me.id, deviceId, featureKey);
        if (!used) {
          await consumeFreeTrial(me.id, deviceId, featureKey);
          toast.info('✨ تم تفعيل تجربتك المجانية الأولى لهذه الميزة!');
          onProceed();
          return;
        }
        setMembershipGateModal({
          kind: 'buy_vip',
          title: 'اشترى عضوية للاستفادة من الميزات',
          subtitle: 'استنفدت تجربتك المجانية الأولى لهذه الميزة. يمكنك الترقية لإحدى الرتب الآن للاستمتاع بجميع المزايا بلا قيود.',
        });
      } finally {
        starterGateBusyRef.current = false;
      }
    },
    [deviceId]
  );

  // Create Room Handler
  const handleOpenCreateVoiceRoom = () => {
    void runWithStarterOrMemberGate('create_voice_room', () => {
      setCreateRoomType('live_audio');
      setIsCreateRoomOpen(true);
    });
  };

  const handleOpenCreateTextRoom = () => {
    void runWithStarterOrMemberGate('create_text_room', () => {
      setCreateRoomType('text_only');
      setIsCreateRoomOpen(true);
    });
  };

  const handleCreateRoom = async (newRoom: Room, cost: number) => {
    const me = currentUserRef.current;
    const isOwnerAccount = isUserAdminOrOwner(me);
    const nextUser: User = {
      ...me,
      coins: cost > 0 && !isOwnerAccount ? Math.max(0, me.coins - cost) : me.coins,
      roomsCreatedCount: (me.roomsCreatedCount || 0) + 1,
    };
    setCurrentUser(nextUser);
    syncUserProfileToFirebase(nextUser).catch(() => {});

    const created: Room = {
      ...newRoom,
      activeUsers: 1,
      visitorsCount: '1',
      ownerId: me.id,
      hostId: me.id,
      createdAt: Date.now(),
      isClosed: false,
    };
    setRooms((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
    try {
      await saveCreatedRoomToFirestore(created);
    } catch {
      toast.warning('تم فتح الغرفة محلياً — يرجى التحقق من اتصال الشبكة للمزامنة');
    }
    notifyFriendsRoomCreated(nextUser, created).catch(() => {});
    toast.success(`تم إنشاء غرفة "${created.title}" بنجاح ✨`);
    handleSelectRoom(created);
  };

  const handleCloseRoom = useCallback(async (roomId: string) => {
    if (!roomId || OFFICIAL_PUBLIC_ROOM_IDS.has(roomId)) return;
    const me = currentUserRef.current;
    await closeRoomInDB(roomId, me.id).catch(() => {});
    realtimeSocket.sendRoomClosed(roomId, me.id, 'تم إغلاق الغرفة بواسطة المضيف');
    setRooms((prev) => {
      const next = prev.filter((r) => r.id !== roomId);
      try {
        localStorage.setItem('arab_chat_rooms', JSON.stringify(next));
      } catch {}
      return next;
    });
    try {
      const channel = new BroadcastChannel('arab_egypt_chat_bus');
      channel.postMessage({ type: 'PRIVATE_ROOM_DELETED', payload: { roomId } });
      channel.close();
    } catch {}
    if (activeRoomRef.current?.id === roomId) {
      closeAllModals();
      setActiveRoom(null);
    }
    toast.success('تم إغلاق الغرفة بواسطة المضيف');
  }, [closeAllModals]);

  // Update Speakers on Stage
  const handleUpdateSpeakers = (updatedSpeakers: SpeakerSeat[]) => {
    if (!activeRoom) return;
    const updated = { ...activeRoom, speakers: updatedSpeakers };
    setActiveRoom(updated);
    setRooms(rooms.map((r) => (r.id === activeRoom.id ? updated : r)));
  };

  // Apply the owner's selected wallpaper to both official public rooms.
  // Custom rooms continue to keep their own independent background.
  const handleUpdateRoomBackground = async (roomId: string, backgroundTheme: string) => {
    const normalized = backgroundTheme && backgroundTheme !== 'default' ? backgroundTheme : undefined;
    try {
      await setRoomBackgroundTheme(roomId, normalized || 'default');
      setRooms((prev) =>
        prev.map((r) => (r.id === roomId ? { ...r, backgroundTheme: normalized } : r))
      );
      setActiveRoom((prev) =>
        prev && prev.id === roomId ? { ...prev, backgroundTheme: normalized } : prev
      );
      return true;
    } catch (error) {
      console.warn('Room background save failed:', error);
      toast.warning('تعذر حفظ خلفية الغرفة على Firebase. لم يتم اعتماد التغيير.');
      return false;
    }
  };

  // Toggle Room Lock State (Room Managers)
  const handleUpdateRoomLock = async (roomId: string, isLocked: boolean) => {
    const nextLocked = Boolean(isLocked);
    try {
      await setRoomLockState(roomId, nextLocked, currentUserRef.current.id);
      setRooms((prev) =>
        prev.map((r) => (r.id === roomId ? { ...r, isLocked: nextLocked } : r))
      );
      setActiveRoom((prev) =>
        prev && prev.id === roomId ? { ...prev, isLocked: nextLocked } : prev
      );
      return true;
    } catch (error) {
      console.warn('Room lock save failed:', error);
      toast.warning('تعذر حفظ حالة الغرفة على Firebase. لم يتم اعتماد التغيير.');
      return false;
    }
  };

  // Upgrade VIP Tier
  const handleUpgradeTier = (tier: VipTier) => {
    setCurrentUser((prev) => ({
      ...prev,
      role: tier.id as any,
      vipBadge: tier.badge,
      coins: prev.coins + tier.coinsBonus,
      frameStyle:
        tier.id === 'vip_diamond'
          ? 'border-cyan-400 shadow-[0_0_18px_rgba(6,182,212,0.8)]'
          : 'border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.6)]',
    }));
    toast.vip(`تهانينا! تم تفعيل عضوية ${tier.name} بنجاح 👑`);
  };

  // Update Balance
  const handleUpdateUserBalance = async (newCoins: number, newEarningsEgp: number) => {
    const baseUser = currentUserRef.current;
    const updatedUser: User = {
      ...baseUser,
      coins: newCoins,
      earningsEgp: newEarningsEgp,
      earningsUsd: Number((newEarningsEgp / 47.5).toFixed(2)),
    };
    try {
      await syncUserProfileToFirebase(updatedUser).catch((error) => console.warn('Profile sync failed:', error));
      setCurrentUser(updatedUser);
      applyUserPatchGlobally(updatedUser.id, {
        coins: updatedUser.coins,
        earningsEgp: updatedUser.earningsEgp,
        earningsUsd: updatedUser.earningsUsd,
      });
    } catch (error) {
      console.warn('User balance persistence failed:', error);
      toast.warning('تعذر حفظ الرصيد على Firebase. لم يتم تأكيد تحديث الرصيد.');
    }
  };

  // Host Invite to Mic removed cleanly (text-first experience)

  // Room Invitation from Online Users Modal (works inside active room)
  const handleInviteUserToMic = (user: User) => {
    if (activeRoom) {
      sendRoomInvitation({
        roomId: activeRoom.id,
        roomTitle: activeRoom.title,
        isPrivate: activeRoom.isPrivate,
        fromUser: currentUserRef.current,
        targetUserId: user.id,
      }).catch(() => {});
      showAppNotice(`تم إرسال دعوة الانضمام إلى الغرفة إلى ${user.name} بنجاح! 🚪`, 'info');
    } else {
      showAppNotice(`يرجى دخول أي غرفة أولاً لدعوة ${user.name} للانضمام.`, 'warn');
    }
  };

  // Open Direct Chat With User (inside Side Drawer without kicking user out of active room)
  const handleOpenPrivateChatWith = useCallback((user: User) => {
    clearUnreadForSender(user.id);
    closeAllModals();
    setTargetChatUser(user);
    setIsInsidePrivateChat(true);
    setIsPrivateChatDrawerOpen(true);
  }, [clearUnreadForSender, closeAllModals]);

  // Leave room: Immediately close ANY host-created custom room on host exit and eject occupants cleanly
  const handleLeaveRoom = (roomToLeave?: Room | null) => {
    const target = roomToLeave || activeRoom;
    const me = currentUserRef.current;
    if (target) {
      if (!target.isPrivate && me?.id) {
        void markRoomAsReadInDB(me.id, target.id, getServerNowMs());
      }
      const isCustomRoom = !OFFICIAL_PUBLIC_ROOM_IDS.has(target.id);
      const isCreatorOrHost = target.ownerId === me.id || target.hostId === me.id;
      if (isCustomRoom && isCreatorOrHost) {
        closeRoomInDB(target.id, me.id).catch(() => {});
        realtimeSocket.sendRoomClosed(target.id, me.id, 'تم إغلاق الغرفة بواسطة المضيف');
        setRooms((prev) => {
          const filtered = prev.filter((r) => r.id !== target.id);
          try {
            localStorage.setItem('arab_chat_rooms', JSON.stringify(filtered));
          } catch {}
          return filtered;
        });

        try {
          const channel = new BroadcastChannel('arab_egypt_chat_bus');
          channel.postMessage({ type: 'PRIVATE_ROOM_DELETED', payload: { roomId: target.id } });
          channel.close();
        } catch {}
      }
    }
    closeAllModals();
    setActiveRoom(null);
  };

  // Logout Confirmation Modal & Safe State Purge
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [exitConfirmKind, setExitConfirmKind] = useState<'ludo' | 'app' | null>(null);

  useEffect(() => {
    if (!isProfileReady || !currentUser?.id || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const chatWithId = (params.get('chatWith') || '').trim();
    const openFreqParam = (params.get('friendRequests') || '').trim();
    if (chatWithId) {
      try {
        params.delete('chatWith');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState(window.history.state, '', nextUrl);
      } catch {}
      const found = globalOnlineUsersRef.current.find((u) => u.id === chatWithId);
      handleOpenIncomingChat({
        senderId: chatWithId,
        senderName: found?.name || 'عضو شات مصر',
        senderAvatar: found?.avatar || '',
      });
      return;
    }
    if (openFreqParam === '1') {
      try {
        params.delete('friendRequests');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState(window.history.state, '', nextUrl);
      } catch {}
      closeAllModals();
      setIsLudoFullWindowOpen(false);
      setIsFriendRequestsOpen(true);
      return;
    }
    const deepMatchId = (params.get('ludoMatch') || '').trim();
    const deepHostId = (params.get('ludoHost') || '').trim();
    if (!deepMatchId || !deepHostId || handledDeepLinkLudoRef.current === deepMatchId) return;
    handledDeepLinkLudoRef.current = deepMatchId;

    try {
      params.delete('ludoMatch');
      params.delete('ludoHost');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState(window.history.state, '', nextUrl);
    } catch {}

    setAcceptedLudoMatchRef({ hostId: deepHostId, matchId: deepMatchId });
    closeAllModals();
    setActiveRoom(null);
    setCurrentTab('games');
    setIsLudoFullWindowOpen(true);

    if (deepHostId !== currentUser.id) {
      respondToLudoInvite({
        userId: currentUser.id,
        hostId: deepHostId,
        matchId: deepMatchId,
        acceptorUser: currentUser,
        status: 'accepted',
      }).catch(() => {});
    }
    toast.success('تم فتح طاولة اللودو مباشرة 🎲');
  }, [isProfileReady, currentUser, closeAllModals, handleOpenIncomingChat]);

  const handleLogout = useCallback(() => {
    setIsLogoutModalOpen(true);
  }, []);

  // Stable UI callbacks for frozen Home Page / Header / BottomNav (Owner excluded from wallet & VIP purchase screens)
  const openWallet = useCallback(() => {
    const me = currentUserRef.current;
    if (isUserAdminOrOwner(me)) return;
    if (isGuestUser(me)) {
      setMembershipGateModal({
        kind: 'guest_login',
        title: 'سجل الدخول لشراء عضوية',
        subtitle: 'لشحن الكوينز واستخدام المحفظة والعضويات، سجّل دخولك أولاً بحساب Google.',
      });
      return;
    }
    setIsWalletOpen(true);
  }, []);
  const openVip = useCallback(() => {
    const me = currentUserRef.current;
    if (isUserAdminOrOwner(me)) return;
    if (isGuestUser(me)) {
      setMembershipGateModal({
        kind: 'guest_login',
        title: 'سجل الدخول لشراء عضوية',
        subtitle: 'الرتب والعضويات المميزة متاحة لحسابات Google فقط — سجل الدخول الآن للترقية.',
      });
      return;
    }
    setIsVipOpen(true);
  }, []);
  const openProfileTab = useCallback(() => {
    closeAllModals();
    setCurrentTab('profile');
  }, [closeAllModals]);
  const markNotificationRead = useCallback((notificationId: string) => {
    if (!notificationId) return;
    if (notificationId.startsWith('app_update_')) {
      setIsAppUpdateNotifRead(true);
      return;
    }
    if (currentUserRef.current?.id) {
      markUserNotificationsRead(currentUserRef.current.id, [notificationId]).catch(() => {});
    }
    const markList = (prev: RealtimeUserNotification[]) =>
      prev.map((n) => (n.id === notificationId ? { ...n, isRead: true, read: true } : n));
    setGeneralNotifications(markList);
    setForumNotifications(markList);
    setStoryNotifications(markList);
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setIsAppUpdateNotifRead(true);
    const unreadIds = realtimeNotificationsRef.current.filter((n) => !n.isRead).map((n) => n.id);
    if (unreadIds.length > 0 && currentUserRef.current?.id) {
      markUserNotificationsRead(currentUserRef.current.id, unreadIds).catch(() => {});
      const markAllList = (prev: RealtimeUserNotification[]) =>
        prev.map((n) => (n.isRead ? n : { ...n, isRead: true, read: true }));
      setGeneralNotifications(markAllList);
      setForumNotifications(markAllList);
      setStoryNotifications(markAllList);
    }
  }, []);

  const openNotifications = useCallback(() => {
    const currentUnreadIds = bellNotifications
      .filter((n) => !n.isRead)
      .map((n) => n.id);
    setRecentlyViewedUnreadIds(currentUnreadIds);
    setIsNotificationsOpen(true);
  }, [bellNotifications]);

  const closeNotifications = useCallback(() => {
    setIsNotificationsOpen(false);
    setRecentlyViewedUnreadIds([]);
  }, []);
  const openOnlineUsers = useCallback(() => {
    closeAllModals();
    setIsOnlineUsersOpen(true);
  }, [closeAllModals]);
  const openFriendRequests = useCallback(() => {
    closeAllModals();
    setSeenFriendRequestIds((prev) => {
      const next = new Set(prev);
      pendingFriendRequests.forEach((r) => next.add(`${r.id}:${r.createdAt || 0}`));
      return next;
    });
    setIsFriendRequestsOpen(true);
  }, [closeAllModals, pendingFriendRequests]);

  const handleBellNotificationClick = useCallback(
    (n: RealtimeUserNotification) => {
      if (!n) return;
      if (n.kind === 'friend_request') {
        openFriendRequests();
        return;
      }
      if (n.kind === 'ludo_invite') {
        closeAllModals();
        setActiveRoom(null);
        setCurrentTab('games');
        if (n.refId) {
          getLudoInviteById(n.refId)
            .then((inv) => {
              if (!inv) {
                toast.info('انتهت صلاحية دعوة اللودو أو تم إغلاق الطاولة');
                return;
              }
              if (inv.status === 'pending') {
                dismissedLudoInviteIdsRef.current.delete(inv.matchId);
                setIncomingLudoInvite(inv);
              } else if (inv.status === 'accepted') {
                registerWatchedLudoRoom(inv.hostId, inv.matchId);
                setAcceptedLudoMatchRef({ hostId: inv.hostId, matchId: inv.matchId });
                setIsLudoFullWindowOpen(true);
              } else {
                toast.info('انتهت صلاحية هذه الدعوة');
              }
            })
            .catch(() => {});
        }
        return;
      }
      if (n.kind === 'friend_accept') {
        const friendId = n.actorId || n.refId || '';
        if (friendId) {
          closeAllModals();
          handleOpenIncomingChat({
            senderId: friendId,
            senderName: n.actorName || 'صديقك',
            senderAvatar: n.actorAvatar || '',
          });
        }
        return;
      }
      if (n.kind === 'room_created' || n.kind === 'room_reply') {
        closeAllModals();
        const targetRoomId = String(n.refId || '').split('::')[0];
        const targetRoom = roomsRef.current.find((r) => r.id === targetRoomId);
        if (targetRoom) {
          handleSelectRoom(targetRoom);
        } else {
          toast.info('هذه الغرفة أُغلقت ولم تعد متاحة');
        }
        return;
      }
      if (n.kind === 'forum_like' || n.kind === 'forum_comment' || n.kind === 'forum_post' || n.kind === 'forum_mention') {
        closeAllModals();
        setActiveRoom(null);
        setIsLudoFullWindowOpen(false);
        setCurrentTab('home');
        if (n.refId) {
          setPendingForumJump({
            postId: n.refId,
            openSection: n.kind === 'forum_like' ? 'likes' : 'comments',
            seq: Date.now(),
          });
        }
        return;
      }
      if (n.kind === 'story_like' || n.kind === 'story_comment' || n.kind === 'story' || n.kind === 'story_view' || n.kind === 'story_follow') {
        closeAllModals();
        setActiveRoom(null);
        setIsLudoFullWindowOpen(false);
        setCurrentTab('home');
        if (n.refId) {
          setPendingStoryJump({
            storyId: n.refId,
            openSection: n.kind === 'story_like' ? 'likes' : 'comments',
            seq: Date.now(),
          });
        }
        return;
      }
      if (n.kind === 'admin_coins') {
        closeAllModals();
        openWallet();
        return;
      }
      if (
        n.kind === 'promotion' ||
        n.kind === 'broadcast' ||
        n.kind === 'admin_notice' ||
        n.kind === 'admin_mute' ||
        n.kind === 'admin_ban' ||
        n.kind === 'admin_kick'
      ) {
        closeAllModals();
        setActiveRoom(null);
        setIsLudoFullWindowOpen(false);
        setCurrentTab(n.kind === 'promotion' ? 'profile' : 'home');
      }
    },
    [closeAllModals, openFriendRequests, handleSelectRoom, handleOpenIncomingChat, openWallet, registerWatchedLudoRoom]
  );
  const openAdminAt = useCallback((tab: 'users' | 'user_reports' | 'payments' = 'users') => {
    setAdminInitialTab(tab);
    setIsAdminOpen(true);
  }, []);

  const openAdmin = useCallback(() => {
    const defaultTab =
      ownerPendingSummary.pendingPaymentsCount > 0
        ? 'payments'
        : ownerPendingSummary.pendingReportsCount > 0
        ? 'user_reports'
        : 'users';
    setAdminInitialTab(defaultTab);
    setIsAdminOpen(true);
  }, [ownerPendingSummary.pendingPaymentsCount, ownerPendingSummary.pendingReportsCount]);
  const openRadio = useCallback(() => setIsRadioModalOpen(true), []);
  const openMissions = useCallback(() => {
    if (isUserAdminOrOwner(currentUserRef.current)) return;
    setIsDailyMissionsOpen(true);
  }, []);
  const handleSendGiftToUser = useCallback((user: User) => {
    setSelectedProfileUser(null);
    setGiftRecipientUser(user);
    setIsGiftModalOpen(true);
  }, []);
  const openMessagesDrawer = useCallback(() => {
    closeAllModals();
    setIsInsidePrivateChat(false);
    setTargetChatUser(null);
    setIsPrivateChatDrawerOpen(true);
  }, [closeAllModals]);
  const handleClaimSharedRewardCoins = useCallback((coins: number, label?: string) => {
    const updated = { ...currentUserRef.current, coins: currentUserRef.current.coins + coins };
    setCurrentUser(updated);
    syncUserProfileToFirebase(updated).catch((error) => console.warn('Profile sync failed:', error));
    toast.coins(`مبروك! تم استلام +${coins} كوينز من ${label} 🎉`);
  }, []);
  const handleShareForumPostToPrivateChat = useCallback((post: ForumPost) => {
    const excerpt = (post.text || '').trim().split('\n')[0].slice(0, 80) || 'منشور في منتدى شات مصر';
    const postLink = `${window.location.origin}/?post=${encodeURIComponent(post.id)}#forum-post-${encodeURIComponent(post.id)}`;
    const draft = `📌 مشاركة منشور من "${post.authorName}":\n${excerpt}\n\n🔗 رابط المنشور: ${postLink}`;
    closeAllModals();
    setPrivateChatDraft(draft);
    setTargetChatUser(null);
    setIsInsidePrivateChat(false);
    setIsPrivateChatDrawerOpen(true);
    toast.info('اختر الصديق أو العضو لإرسال المنشور له في الخاص 📩');
  }, [closeAllModals]);

  const handleDeleteNotification = useCallback((notificationId: string) => {
    if (!notificationId) return;
    if (notificationId.startsWith('app_update_')) {
      setIsAppUpdateNotifRead(true);
      setAppUpdateNotice(null);
      return;
    }
    if (currentUserRef.current?.id) {
      deleteUserNotification(currentUserRef.current.id, notificationId).catch(() => {});
    }
    const filterFn = (prev: RealtimeUserNotification[]) => prev.filter((n) => n.id !== notificationId);
    setGeneralNotifications(filterFn);
    setForumNotifications(filterFn);
    setStoryNotifications(filterFn);
  }, []);

  const handleClearAllNotifications = useCallback(() => {
    setIsAppUpdateNotifRead(true);
    setAppUpdateNotice(null);
    if (currentUserRef.current?.id) {
      clearAllUserNotifications(currentUserRef.current.id).catch(() => {});
    }
    setGeneralNotifications([]);
    setForumNotifications([]);
    setStoryNotifications([]);
  }, []);

  const openSettings = useCallback(() => {
    setSettingsSection('general');
    setIsSettingsOpen(true);
  }, []);

  const openSupportFromHeader = useCallback(() => {
    closeAllModals();
    setSettingsSection('support');
    setIsSettingsOpen(true);
  }, [closeAllModals]);

  const handleBottomTabChange = useCallback((tab: NavTab) => {
    closeAllModals();
    setIsInsidePrivateChat(false);
    setTargetChatUser(null);
    if (tab === 'chat') {
      setIsPrivateChatDrawerOpen(true);
      return;
    }
    setCurrentTab(tab);
    if (tab === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [closeAllModals]);

  const openLeaderboard = useCallback(() => setIsLeaderboardOpen(true), []);

  const confirmLogout = async () => {
    setIsLogoutModalOpen(false);
    closeAllModals();
    globalRadioPlayer.stop();
    sounds.stopCallRing();
    setIncomingCall(null);
    setActiveRoom(null);
    setTargetChatUser(null);
    activePrivatePeerIdRef.current = null;
    setIsInsidePrivateChat(false);
    setIsPrivateChatDrawerOpen(false);
    setPendingFriendRequests([]);
    setSeenFriendRequestIds(new Set());
    seenFriendBannerIdsRef.current.clear();
    processedBrowserNotifFreqIdsRef.current.clear();
    seenFriendAcceptKeysRef.current.clear();
    setFriendReqBanner(null);
    setDmBannerList([]);
    dmBannerTimersRef.current.forEach((t) => clearTimeout(t));
    dmBannerTimersRef.current.clear();
    setUnreadSendersMap({});
    processedUnreadDmIdsRef.current.clear();
    processedBannerDmIdsRef.current.clear();
    processedBrowserNotifDmIdsRef.current.clear();
    recentlyClearedPeerRef.current.clear();
    seenNotifIdsRef.current.clear();
    seenLudoAcceptIdsRef.current.clear();
    setGeneralNotifications([]);
    setForumNotifications([]);
    setStoryNotifications([]);
    setLiveFriendsList([]);
    setActiveRoomMessages([]);
    try {
      sessionStorage.removeItem('shat_masr_fcm_synced');
    } catch {}
    setCurrentTab('home');

    loggingOutRef.current = true;
    try {
      await Promise.race([
        Promise.allSettled([
          markUserPresenceOffline(currentUser.id, activeRoomRef.current?.id),
          logOutUser(),
        ]),
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);
    } catch (e) {
      console.warn('Logout notice:', e);
    }

    localStorage.removeItem('arab_chat_userId');
    localStorage.removeItem('arab_chat_user');
    localStorage.removeItem('arab_chat_guest_id');
    localStorage.removeItem('arab_chat_auth_email');
    localStorage.removeItem('arab_chat_auth_phone');
    localStorage.removeItem('shat_masr_has_entered');
    localStorage.removeItem('arab_chat_has_entered');
    const nextUser = getOrCreateUser();
    setCurrentUser(nextUser);
    setAuthModalMode('exclusive_auth');
    setIsWelcomeAuthOpen(false);
    setTimeout(() => {
      loggingOutRef.current = false;
    }, 300);
  };

  const popStateSnapshotRef = useRef({
    exitConfirmKind, isAdminOpen, isWalletOpen, isVipOpen, isGiftModalOpen, isCreateRoomOpen,
    isNotificationsOpen, isOnlineUsersOpen, isAllMembersOpen, isPrivateChatDrawerOpen, isRadioModalOpen,
    isLeaderboardOpen, selectedProfileUser, isPhoneAuthOpen, isPrivatePromptOpen,
    isDailyMissionsOpen, isFriendRequestsOpen, isSettingsOpen, isWallpapersModalOpen,
    isInsidePrivateChat, activeRoom, isLudoFullWindowOpen, currentTab,
  });

  useEffect(() => {
    popStateSnapshotRef.current = {
      exitConfirmKind, isAdminOpen, isWalletOpen, isVipOpen, isGiftModalOpen, isCreateRoomOpen,
      isNotificationsOpen, isOnlineUsersOpen, isAllMembersOpen, isPrivateChatDrawerOpen, isRadioModalOpen,
      isLeaderboardOpen, selectedProfileUser, isPhoneAuthOpen, isPrivatePromptOpen,
      isDailyMissionsOpen, isFriendRequestsOpen, isSettingsOpen, isWallpapersModalOpen,
      isInsidePrivateChat, activeRoom, isLudoFullWindowOpen, currentTab,
    };
  }, [
    exitConfirmKind, isAdminOpen, isWalletOpen, isVipOpen, isGiftModalOpen, isCreateRoomOpen,
    isNotificationsOpen, isOnlineUsersOpen, isAllMembersOpen, isPrivateChatDrawerOpen, isRadioModalOpen,
    isLeaderboardOpen, selectedProfileUser, isPhoneAuthOpen, isPrivatePromptOpen,
    isDailyMissionsOpen, isFriendRequestsOpen, isSettingsOpen, isWallpapersModalOpen,
    isInsidePrivateChat, activeRoom, isLudoFullWindowOpen, currentTab,
  ]);

  // Hardware Back Button & Mobile History Handling (Stable single mount listener — zero stack bloat)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      window.history.pushState({ app: 'arab_egypt_chat' }, '');
    } catch {}

    const handlePopState = () => {
      try {
        window.history.pushState({ app: 'arab_egypt_chat' }, '');
      } catch {}

      const snap = popStateSnapshotRef.current;

      // 1. Close open modals first
      if (snap.exitConfirmKind) { setExitConfirmKind(null); return; }
      if (snap.isAdminOpen) { setIsAdminOpen(false); return; }
      if (snap.isWalletOpen) { setIsWalletOpen(false); return; }
      if (snap.isVipOpen) { setIsVipOpen(false); return; }
      if (snap.isGiftModalOpen) { setIsGiftModalOpen(false); return; }
      if (snap.isCreateRoomOpen) { setIsCreateRoomOpen(false); return; }
      if (snap.isNotificationsOpen) { closeNotifications(); return; }
      if (snap.isOnlineUsersOpen) { setIsOnlineUsersOpen(false); return; }
      if (snap.isAllMembersOpen) { setIsAllMembersOpen(false); return; }
      if (snap.isPrivateChatDrawerOpen) {
        if (snap.isInsidePrivateChat) {
          setIsInsidePrivateChat(false);
          setTargetChatUser(null);
        } else {
          setIsPrivateChatDrawerOpen(false);
        }
        return;
      }
      if (snap.isRadioModalOpen) { setIsRadioModalOpen(false); return; }
      if (snap.isLeaderboardOpen) { setIsLeaderboardOpen(false); return; }
      if (snap.selectedProfileUser) { setSelectedProfileUser(null); return; }
      if (snap.isPhoneAuthOpen) { setIsPhoneAuthOpen(false); return; }
      if (snap.isPrivatePromptOpen) { setIsPrivatePromptOpen(false); return; }
      if (snap.isDailyMissionsOpen) { setIsDailyMissionsOpen(false); return; }
      if (snap.isFriendRequestsOpen) { setIsFriendRequestsOpen(false); return; }
      if (snap.isSettingsOpen) { setIsSettingsOpen(false); return; }
      if (snap.isWallpapersModalOpen) { setIsWallpapersModalOpen(false); return; }

      // Exit active 1-on-1 private chat directly without exit confirmation
      if (snap.isInsidePrivateChat) {
        setIsInsidePrivateChat(false);
        setTargetChatUser(null);
        return;
      }

      // Exit active public room directly without exit confirmation
      if (snap.activeRoom) {
        handleLeaveRoom(snap.activeRoom);
        return;
      }

      // Confirm before leaving full-window Ludo
      if (snap.isLudoFullWindowOpen) {
        setExitConfirmKind('ludo');
        return;
      }

      // Return to 'home' tab
      if (snap.currentTab !== 'home') {
        setCurrentTab('home');
        return;
      }

      // Confirm before exiting the app itself from root home
      setExitConfirmKind('app');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Friend Request Accept / Decline (Optimistic UI with safe rollback)
  const handleAcceptFriendRequest = async (req: FriendRequest) => {
    const senderId = req.senderId || req.fromId || '';
    const senderName = req.senderName || req.fromName || 'عضو شات مصر';
    const senderAvatar = req.senderAvatar || req.fromAvatar || '';
    if (!senderId) return;
    const prevPending = pendingFriendRequests;
    const prevBanner = friendReqBanner;
    setPendingFriendRequests(prev => prev.filter(r => r.id !== req.id));
    setFriendReqBanner(curr => (curr?.id === req.id ? null : curr));
    setGeneralNotifications((prev) =>
      prev.map((n) =>
        n.kind === 'friend_request' && (n.refId === req.id || n.actorId === senderId)
          ? { ...n, isRead: true, read: true }
          : n
      )
    );
    try {
      await acceptFriendRequestInDB(
        currentUser.id,
        {
          id: senderId,
          name: senderName,
          avatar: senderAvatar
        },
        currentUser,
        req.id
      );
      toast.success(`تم قبول طلب صداقة ${senderName} بنجاح! 🤝`, {
        description: 'تمت إضافته فوراً إلى قائمة أصدقائك'
      });
    } catch {
      setPendingFriendRequests(prevPending);
      setFriendReqBanner(prevBanner);
      toast.error('تعذر قبول طلب الصداقة، يرجى المحاولة مجدداً');
    }
  };

  const handleDeclineFriendRequest = async (reqId: string, senderId?: string) => {
    if (!reqId && !senderId) return;
    const prevPending = pendingFriendRequests;
    const prevBanner = friendReqBanner;
    setPendingFriendRequests(prev => prev.filter(r => r.id !== reqId));
    setFriendReqBanner(curr => (curr?.id === reqId ? null : curr));
    setGeneralNotifications((prev) =>
      prev.map((n) =>
        n.kind === 'friend_request' && ((reqId && n.refId === reqId) || (senderId && n.actorId === senderId))
          ? { ...n, isRead: true, read: true }
          : n
      )
    );
    try {
      await declineFriendRequestInDB(currentUser.id, reqId, senderId);
      sounds.playNotificationChime();
      toast.info('تم رفض طلب الصداقة');
    } catch {
      setPendingFriendRequests(prevPending);
      setFriendReqBanner(prevBanner);
      toast.error('تعذر رفض طلب الصداقة، يرجى المحاولة مجدداً');
    }
  };

  // Switch active user account (strictly isolated per UID)
  const handleSwitchUser = (newUser: User) => {
    const prevUid = currentUserRef.current?.id;
    if (prevUid && prevUid !== newUser.id) {
      setActiveRoom(null);
      setTargetChatUser(null);
      activePrivatePeerIdRef.current = null;
      setIsInsidePrivateChat(false);
      setIsPrivateChatDrawerOpen(false);
      setPendingFriendRequests([]);
      setSeenFriendRequestIds(new Set());
      seenFriendBannerIdsRef.current.clear();
      processedBrowserNotifFreqIdsRef.current.clear();
      seenFriendAcceptKeysRef.current.clear();
      setFriendReqBanner(null);
      setDmBannerList([]);
      dmBannerTimersRef.current.forEach((t) => clearTimeout(t));
      dmBannerTimersRef.current.clear();
      setUnreadSendersMap({});
      processedUnreadDmIdsRef.current.clear();
      processedBannerDmIdsRef.current.clear();
      processedBrowserNotifDmIdsRef.current.clear();
      recentlyClearedPeerRef.current.clear();
      seenNotifIdsRef.current.clear();
      seenLudoAcceptIdsRef.current.clear();
      setGeneralNotifications([]);
      setForumNotifications([]);
      setStoryNotifications([]);
      setLiveFriendsList([]);
      setActiveRoomMessages([]);
      try {
        sessionStorage.removeItem('shat_masr_fcm_synced');
      } catch {}
    }
    let sid = newUser.sessionId || currentUser.sessionId;
    try {
      if (!sid) {
        sid = sessionStorage.getItem('shat_masr_session_id') || ('sess_' + Math.random().toString(36).substring(2, 9));
        sessionStorage.setItem('shat_masr_session_id', sid);
      }
    } catch {}
    const enriched: User = { ...newUser, sessionId: sid };
    try {
      localStorage.setItem('arab_chat_userId', enriched.id);
    } catch {}
    saveCompactUserToStorage(enriched);
    setCurrentUser(enriched);
    syncUserProfileToFirebase(enriched).catch((error) => console.warn('Profile sync failed:', error));
    realtimeSocket.connect(enriched);
  };

  const fontClass =
    currentUser.fontPreference === 'amiri'
      ? 'font-["Amiri"]'
      : currentUser.fontPreference === 'tajawal'
      ? 'font-["Tajawal"]'
      : 'font-["Cairo"]';

  const openExclusiveAuthModal = useCallback(() => {
    setAuthModalMode('exclusive_auth');
    setIsWelcomeAuthOpen(true);
  }, []);

  const toasterOptions = useMemo(() => getToasterOptions(isDarkMode), [isDarkMode]);

  // Initial Full-Screen Arabic RTL Welcome Screen until user taps "دخول فوري بدون تسجيل" or logs in
  if (!isProfileReady) {
    return (
      <div className={`h-[var(--app-height,100dvh)] overflow-y-auto overscroll-contain text-slate-900 dark:text-slate-100 transition-colors duration-300 ${fontClass}`}>
        <Toaster
          position="top-center"
          dir="rtl"
          richColors
          closeButton
          expand={false}
          theme={isDarkMode ? 'dark' : 'light'}
          style={{ zIndex: 300 }}
          icons={TOASTER_ICONS}
          toastOptions={toasterOptions}
        />
        <WelcomeScreen
          currentUser={currentUser}
          onEnterApp={(u) => {
            localStorage.setItem('shat_masr_has_entered', 'true');
            handleSwitchUser(u);
            setIsWelcomeAuthOpen(false);
            requestPushNotificationPermission().catch(() => {});
          }}
        />
      </div>
    );
  }

  return (
    <div className={`app-viewport-shell w-full flex flex-col overflow-hidden overscroll-none original-app-bg text-slate-900 dark:text-slate-100 transition-colors duration-300 ${fontClass}`}>
      
      {/* Sonner Professional Toast Notifications (z-index 300) */}
      <Toaster
        position="top-center"
        dir="rtl"
        richColors
        closeButton
        expand={false}
        theme={isDarkMode ? 'dark' : 'light'}
        style={{ zIndex: 300 }}
        icons={TOASTER_ICONS}
        toastOptions={toasterOptions}
      />

      {/* Forced Update Blocking Overlay (only when remote config forceUpdate === true) */}
      {remoteVersionInfo?.forceUpdate && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[300] flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4"
        >
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-indigo-400 rounded-3xl p-6 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center mx-auto">
              <Download className="w-8 h-8 animate-bounce" />
            </div>
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              يتوفر تحديث إجباري جديد ({remoteVersionInfo.version})
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {remoteVersionInfo.message || 'يرجى تحديث التطبيق الآن للاستمتاع بأحدث المزايا وتحسينات الأمان والأداء.'}
            </p>
            <button
              type="button"
              onClick={() => applySmoothAppUpdate(remoteVersionInfo.version)}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-black text-xs shadow-lg cursor-pointer"
            >
              تحديث الآن 🔄
            </button>
          </div>
        </div>
      )}

      {/* Live Floating Top Notification Banners (Global Join, DM Notice, Friend Request, App Update) */}
      <div
        dir="rtl"
        className="fixed top-3 left-1/2 -translate-x-1/2 z-[300] w-[calc(100%-1.5rem)] max-w-md flex flex-col gap-2 pointer-events-none"
      >
        <AnimatePresence initial={false}>
          {/* Silent Firestore App Version Update Banner (non-blocking unless forceUpdate; once per version) */}
          {remoteVersionInfo && remoteVersionInfo.notificationsEnabled && !remoteVersionInfo.forceUpdate && !isRemoteBannerDismissed && (
            <motion.div
              key={`remote-ver-${remoteVersionInfo.version}`}
              initial={{ opacity: 0, y: -12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.97 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => {
                try {
                  localStorage.setItem(`seen_update_for_version_${remoteVersionInfo.version}`, 'true');
                } catch {}
                applySmoothAppUpdate(remoteVersionInfo.version);
              }}
              className="pointer-events-auto cursor-pointer flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl bg-gradient-to-l from-emerald-600 to-teal-600 text-white shadow-2xl border border-white/25"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Download className="w-4 h-4 text-emerald-200 shrink-0" />
                <p className="text-xs font-black truncate">يوجد تحديث جديد - اضغط للتحديث</p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  try {
                    localStorage.setItem(`seen_update_for_version_${remoteVersionInfo.version}`, 'true');
                  } catch {}
                  setIsRemoteBannerDismissed(true);
                }}
                aria-label="إغلاق"
                className="p-1 rounded-full hover:bg-white/20 text-white/90 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          )}
          {/* App Update Push Banner (once per version) */}
          {appUpdateNotice && (
            <motion.div
              key={`update-${appUpdateNotice.timestamp || appUpdateNotice.version}`}
              initial={{ opacity: 0, y: -12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.97 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl bg-gradient-to-l from-indigo-600 via-purple-600 to-fuchsia-600 text-white shadow-2xl border border-white/25"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-amber-300 shrink-0 animate-pulse" />
                <p className="text-xs font-black truncate">{appUpdateNotice.message}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.setItem(`seen_update_for_version_${appUpdateNotice.version}`, 'true');
                    } catch {}
                    applySmoothAppUpdate(appUpdateNotice.version);
                  }}
                  className="px-2.5 py-1 rounded-xl bg-white text-indigo-700 hover:bg-amber-50 text-[11px] font-black flex items-center gap-1 shadow-sm active:scale-95 transition cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>تحديث الآن</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.setItem(`seen_update_for_version_${appUpdateNotice.version}`, 'true');
                    } catch {}
                    setAppUpdateNotice(null);
                  }}
                  aria-label="إغلاق"
                  className="p-1 rounded-full hover:bg-white/20 text-white/90 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          )}

          {/* Unified Stacked Floating Notifications (5s auto-dismiss, paused on hover/press/typing) */}
          {(() => {
            const stackItems: LiveFloatingToastItem[] = [];

            dmBannerList.forEach((dm) => {
              stackItems.push({
                key: `dm-${dm.id}`,
                senderId: dm.senderId,
                senderName: dm.senderName,
                senderAvatar: dm.senderAvatar,
                preview: dm.preview || 'رسالة خاصة جديدة',
                typeBadge: 'الآن • رسالة خاصة',
                primaryLabel: 'فتح',
                quickReplyEnabled: true,
                onQuickReply: async (replyText) => {
                  const targetOnlineSession = globalOnlineUsersRef.current.find((u) => u.id === dm.senderId)?.sessionId;
                  await sendDirectMessage(currentUserRef.current.id, dm.senderId, {
                    senderId: currentUserRef.current.id,
                    senderName: currentUserRef.current.name,
                    senderAvatar: currentUserRef.current.avatar,
                    senderRole: currentUserRef.current.role,
                    senderVipBadge: currentUserRef.current.vipBadge,
                    recipientName: dm.senderName,
                    recipientAvatar: dm.senderAvatar,
                    recipientSessionId: targetOnlineSession,
                    content: replyText,
                    text: replyText,
                    type: 'private',
                  });
                  clearUnreadForSender(dm.senderId);
                  toast.success(`تم إرسال ردك السريع إلى ${dm.senderName} ✅`);
                },
                onPrimary: () =>
                  handleOpenIncomingChat({
                    senderId: dm.senderId,
                    senderName: dm.senderName,
                    senderAvatar: dm.senderAvatar,
                  }),
                onDismiss: () => dismissDmBanner(dm.id),
              });
            });

            liveAlertBanners.forEach((alert) => {
              stackItems.push({
                key: `alert-${alert.id}`,
                senderId: alert.senderId,
                senderName: alert.senderName,
                senderAvatar: alert.senderAvatar,
                preview: alert.preview,
                typeBadge: alert.typeBadge,
                primaryLabel: alert.primaryLabel,
                onPrimary: () => {
                  dismissLiveAlertBanner(alert.id);
                  alert.onPrimary();
                },
                onDismiss: () => dismissLiveAlertBanner(alert.id),
              });
            });

            if (friendReqBanner) {
              stackItems.push({
                key: `freq-${friendReqBanner.id}`,
                senderId: friendReqBanner.senderId || friendReqBanner.fromId || '',
                senderName: friendReqBanner.senderName || friendReqBanner.fromName || 'عضو شات مصر',
                senderAvatar: friendReqBanner.senderAvatar || friendReqBanner.fromAvatar || '',
                preview: 'أرسل لك طلب صداقة جديد 🤝',
                typeBadge: 'الآن • طلب صداقة',
                primaryLabel: 'قبول',
                secondaryLabel: 'رفض',
                onPrimary: () => handleAcceptFriendRequest(friendReqBanner),
                onSecondary: () =>
                  handleDeclineFriendRequest(
                    friendReqBanner.id,
                    friendReqBanner.senderId || friendReqBanner.fromId
                  ),
                onDismiss: () => {
                  const nextUnseen = pendingFriendRequests.find(
                    (r) => r.id !== friendReqBanner.id && !seenFriendBannerIdsRef.current.has(r.id)
                  );
                  if (nextUnseen) {
                    seenFriendBannerIdsRef.current.add(nextUnseen.id);
                    setFriendReqBanner(nextUnseen);
                  } else {
                    setFriendReqBanner(null);
                  }
                },
              });
            }

            if (incomingRoomInvite) {
              const inv = incomingRoomInvite;
              stackItems.push({
                key: `rinv-${inv.id}`,
                senderId: inv.fromUserId,
                senderName: inv.fromUserName,
                senderAvatar: inv.fromUserAvatar || '',
                preview: `يدعوك للانضمام إلى ${inv.roomTitle}`,
                typeBadge: 'الآن • دعوة غرفة',
                primaryLabel: 'انضمام',
                secondaryLabel: 'تجاهل',
                onPrimary: async () => {
                  dismissedRoomInviteIdsRef.current.add(inv.id);
                  setIncomingRoomInvite(null);
                  await respondToRoomInvitation(currentUser.id, inv.id, 'accepted', inv.roomId);
                  const existingRoom = roomsRef.current.find((r) => r.id === inv.roomId);
                  if (existingRoom) {
                    const granted: Room = {
                      ...existingRoom,
                      allowedUserIds: Array.from(new Set([...(existingRoom.allowedUserIds || []), currentUser.id])),
                    };
                    setRooms((prev) => prev.map((r) => (r.id === granted.id ? granted : r)));
                    handleSelectRoom(granted);
                  } else {
                    const fallbackRoom: Room = {
                      id: inv.roomId,
                      title: inv.roomTitle || 'غرفة الدردشة',
                      description: 'تمت دعوتك للانضمام إلى الغرفة',
                      subtext: `دعوة من ${inv.fromUserName}`,
                      category: inv.isPrivate ? 'member_rooms' : 'general',
                      type: 'text',
                      roomType: 'text_only',
                      icon: '💬',
                      iconBg: 'bg-rose-500',
                      activeUsers: 1,
                      visitorsCount: '1',
                      isLive: false,
                      isVoiceActive: false,
                      accentGradient: 'from-rose-600 to-pink-700',
                      isPrivate: Boolean(inv.isPrivate),
                      ownerId: inv.fromUserId,
                      allowedUserIds: [currentUser.id],
                      speakers: [],
                      moderators: [],
                    };
                    setRooms((prev) => [fallbackRoom, ...prev]);
                    handleSelectRoom(fallbackRoom);
                  }
                },
                onSecondary: () => {
                  dismissedRoomInviteIdsRef.current.add(inv.id);
                  respondToRoomInvitation(currentUser.id, inv.id, 'declined', inv.roomId).catch(() => {});
                  setIncomingRoomInvite(null);
                },
                onDismiss: () => {
                  dismissedRoomInviteIdsRef.current.add(inv.id);
                  setIncomingRoomInvite(null);
                },
              });
            }

            if (ownerRoomJoinRequest) {
              const req = ownerRoomJoinRequest;
              stackItems.push({
                key: `rjoin-${req.id}`,
                senderId: req.userId,
                senderName: req.userName,
                senderAvatar: req.userAvatar || '',
                preview: `يطلب الانضمام إلى غرفتك${req.roomTitle ? ` (${req.roomTitle})` : ''}`,
                typeBadge: 'الآن • طلب دخول',
                primaryLabel: 'قبول',
                secondaryLabel: 'رفض',
                onPrimary: async () => {
                  dismissedOwnerJoinReqIdsRef.current.add(req.id);
                  setOwnerRoomJoinRequest(null);
                  await resolveRoomJoinRequest(req.roomId, req.userId, 'accepted', {
                    ownerId: currentUser.id,
                    roomTitle: req.roomTitle,
                    approverUser: currentUser,
                  });
                  setRooms((prev) =>
                    prev.map((r) =>
                      r.id === req.roomId
                        ? { ...r, allowedUserIds: Array.from(new Set([...(r.allowedUserIds || []), req.userId])) }
                        : r
                    )
                  );
                  toast.success(`تم قبول انضمام ${req.userName} إلى الغرفة ✅`);
                },
                onSecondary: async () => {
                  dismissedOwnerJoinReqIdsRef.current.add(req.id);
                  setOwnerRoomJoinRequest(null);
                  await resolveRoomJoinRequest(req.roomId, req.userId, 'rejected', {
                    ownerId: currentUser.id,
                    roomTitle: req.roomTitle,
                  });
                  toast.info(`تم رفض طلب ${req.userName}`);
                },
                onDismiss: () => {
                  dismissedOwnerJoinReqIdsRef.current.add(req.id);
                  setOwnerRoomJoinRequest(null);
                },
              });
            }

            if (incomingGameChallenge) {
              const ch = incomingGameChallenge;
              stackItems.push({
                key: `gchal-${ch.matchId}`,
                senderId: ch.fromId,
                senderName: ch.fromName,
                senderAvatar: ch.fromAvatar || '',
                preview:
                  ch.wager > 0
                    ? `يتحداك في إكس أو (رهان ${ch.wager} 🪙)`
                    : 'يتحداك في لعبة إكس أو مباشرة ❌⭕',
                typeBadge: 'الآن • تحدي إكس أو',
                primaryLabel: 'لعب',
                secondaryLabel: 'رفض',
                onPrimary: async () => {
                  dismissedGameChallengeIdsRef.current.add(ch.matchId);
                  setIncomingGameChallenge(null);
                  await respondToGameChallenge({
                    userId: currentUser.id,
                    matchId: ch.matchId,
                    acceptorUser: currentUser,
                    status: 'accepted',
                  });
                  setAcceptedGameChallenge({
                    matchId: ch.matchId,
                    opponentId: ch.fromId,
                    opponentName: ch.fromName,
                    opponentAvatar: ch.fromAvatar,
                    wager: ch.wager,
                  });
                  closeAllModals();
                  setActiveRoom(null);
                  setCurrentTab('games');
                },
                onSecondary: () => {
                  dismissedGameChallengeIdsRef.current.add(ch.matchId);
                  setIncomingGameChallenge(null);
                  respondToGameChallenge({
                    userId: currentUser.id,
                    matchId: ch.matchId,
                    acceptorUser: currentUser,
                    status: 'declined',
                  }).catch(() => {});
                },
                onDismiss: () => {
                  dismissedGameChallengeIdsRef.current.add(ch.matchId);
                  setIncomingGameChallenge(null);
                },
              });
            }

            if (incomingLudoInvite) {
              const inv = incomingLudoInvite;
              stackItems.push({
                key: `ludo-inv-${inv.matchId}`,
                senderId: inv.hostId,
                senderName: inv.hostName,
                senderAvatar: inv.hostAvatar || '',
                preview:
                  inv.wager > 0
                    ? `دعوة لطاولة اللودو (${inv.playerCount} لاعبين • رهان ${inv.wager} 🪙)`
                    : `دعوة لطاولة اللودو (${inv.playerCount} لاعبين) 🎲`,
                typeBadge: 'الآن • دعوة لودو',
                primaryLabel: 'انضمام',
                secondaryLabel: 'رفض',
                onPrimary: () => {
                  dismissedLudoInviteIdsRef.current.add(inv.matchId);
                  setIncomingLudoInvite(null);
                  registerWatchedLudoRoom(inv.hostId, inv.matchId);
                  respondToLudoInvite({
                    userId: currentUser.id,
                    hostId: inv.hostId,
                    matchId: inv.matchId,
                    acceptorUser: currentUser,
                    status: 'accepted',
                  }).catch(() => {});
                },
                onSecondary: () => {
                  dismissedLudoInviteIdsRef.current.add(inv.matchId);
                  setIncomingLudoInvite(null);
                  respondToLudoInvite({
                    userId: currentUser.id,
                    hostId: inv.hostId,
                    matchId: inv.matchId,
                    acceptorUser: currentUser,
                    status: 'declined',
                  }).catch(() => {});
                },
                onDismiss: () => {
                  dismissedLudoInviteIdsRef.current.add(inv.matchId);
                  setIncomingLudoInvite(null);
                },
              });
            }

            return stackItems.slice(0, 4).map((item) => {
              const liveSender =
                trulyOnlineUsers.find((u) => u.id === item.senderId) ||
                allRegisteredUsers.find((u) => u.id === item.senderId);
              const senderUser: Partial<User> = liveSender || {
                id: item.senderId,
                name: item.senderName,
                avatar: item.senderAvatar,
                role: 'member',
              };
              return (
                <LiveFloatingToastCard
                  key={item.key}
                  item={item}
                  senderUser={senderUser}
                  notifSoundMuted={notifSoundMuted}
                  autoDismissMs={5000}
                  onToggleMute={() => {
                    const next = !notifSoundMuted;
                    sounds.setNotifSoundMuted(next);
                    setNotifSoundMutedState(next);
                  }}
                />
              );
            });
          })()}
        </AnimatePresence>
      </div>

      {/* 0. Global Admin Animated News Ticker Bar (scrolls left-to-right above header) */}
      {activeAdminTicker &&
        activeAdminTicker.active &&
        activeAdminTicker.text &&
        activeAdminTicker.id !== dismissedTickerId &&
        (!activeAdminTicker.expiresAt || activeAdminTicker.expiresAt > Date.now()) && (
          <div
            dir="ltr"
            className={`relative w-full h-7 overflow-hidden flex items-center border-b shrink-0 z-[190] select-none ${
              activeAdminTicker.category === 'promotion'
                ? 'bg-gradient-to-r from-[#231F20] via-[#451a03] to-[#231F20] border-amber-400/50 text-amber-100'
                : activeAdminTicker.category === 'alert'
                  ? 'bg-gradient-to-r from-rose-950 via-red-900 to-rose-950 border-rose-400/50 text-rose-50'
                  : 'bg-gradient-to-r from-[#0F2744] via-[#1565C0] to-[#0F2744] border-sky-400/50 text-sky-50'
            }`}
          >
            <div className="top-admin-ticker-track">
              <span
                dir="rtl"
                className="inline-flex items-center gap-1.5 text-[11.5px] font-black tracking-normal"
              >
                <Megaphone className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>{activeAdminTicker.text}</span>
                {activeAdminTicker.senderName && (
                  <span className="text-[10px] opacity-80 font-bold">
                    — {activeAdminTicker.senderName}
                  </span>
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedTickerId(activeAdminTicker.id)}
              aria-label="إغلاق شريط الأخبار"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-black/45 hover:bg-black/70 text-white flex items-center justify-center z-10 cursor-pointer transition"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

      {/* 1. Top Header Bar: Unified compact mobile-responsive header - ONLY shown on main screen, hidden inside active room */}
      {!activeRoom && (
        <Header
          currentUser={currentUser}
          onOpenWallet={openWallet}
          onOpenVip={openVip}
          onOpenProfile={openProfileTab}
          onOpenNotifications={openNotifications}
          onOpenOnlineUsers={openOnlineUsers}
          onOpenFriendRequests={openFriendRequests}
          onOpenLeaderboard={openLeaderboard}
          onOpenAdmin={openAdmin}
          pendingFriendRequestsCount={unreadFriendRequestsCount}
          onlineUsersCount={trulyOnlineUsers.length}
          onOpenRadio={openRadio}
          isRadioPlaying={isRadioPlaying}
          onLogout={handleLogout}
          unreadMessagesBySender={unreadMessagesBySender}
          totalUnreadMessagesCount={totalUnreadMessagesCount}
          onOpenSenderChat={handleOpenIncomingChat}
          onClearAllUnreadMessages={clearAllUnreadMessages}
          onOpenMessagesTab={openMessagesDrawer}
          isDarkMode={isDarkMode}
          onToggleDarkMode={toggleDarkMode}
          onOpenSupport={openSupportFromHeader}
          onOpenSettings={openSettings}
          unreadNotificationsCount={unreadNotificationsCount}
          adminPendingCount={isCurrentAdminOrOwner ? ownerPendingSummary.totalPendingCount : 0}
          activeSection={currentTab}
        />
      )}

      {/* Banned Alert Banner */}
      {isUserBannedNow(currentUser) && (
        <div className="bg-rose-600 text-white px-4 py-2.5 text-center text-xs font-black flex flex-wrap items-center justify-center gap-2 shadow-lg sticky top-0 z-[300] animate-in slide-in-from-top">
          <span>
            {!currentUser.isBanned && currentUser.bannedUntil
              ? `🚫 حسابك محظور مؤقتاً حتى ${formatArabicDateTime(currentUser.bannedUntil)}${currentUser.banReason ? ` (${currentUser.banReason})` : ''}`
              : `🚫 حسابك محظور حالياً من قِبل إدارة شات مصر والعرب${currentUser.banReason ? ` (${currentUser.banReason})` : ''}.`}
          </span>
          {isUserAdminOrOwner(currentUser) && (
            <button
              onClick={openAdmin}
              className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-[11px] font-bold border border-white/30 transition-all"
            >
              فتح لوحة الإدارة لفك الحظر
            </button>
          )}
        </div>
      )}

      {/* Muted Alert Banner */}
      {currentUser.isMuted && !isUserBannedNow(currentUser) && (
        <div className="bg-amber-400 text-slate-950 px-4 py-1.5 text-center text-xs font-black flex items-center justify-center gap-2 shadow sticky top-0 z-[300]">
          <span>🔇 أنت مكتوم حالياً بواسطة الإدارة، يمكنك الاستماع فقط ولا يمكنك إرسال الرسائل.</span>
          {isUserAdminOrOwner(currentUser) && (
            <button
              onClick={openAdmin}
              className="px-2 py-0.5 rounded bg-black/15 hover:bg-black/25 text-slate-950 text-[10px] underline font-bold"
            >
              إلغاء الكتم من الإدارة
            </button>
          )}
        </div>
      )}

      {/* Global Live Owner Broadcast Top Bar */}
      {activeOwnerBroadcast?.active &&
        activeOwnerBroadcast.message &&
        activeOwnerBroadcast.id !== dismissedBroadcastId && (
          <div
            dir="rtl"
            className="bg-gradient-to-l from-amber-500 via-yellow-400 to-amber-500 text-slate-950 px-3 sm:px-5 py-2 border-b border-amber-300 shadow-md flex items-center justify-between gap-3 sticky top-0 z-[310]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm sm:text-base shrink-0">📢</span>
              <span className="text-xs sm:text-sm font-black truncate">
                {activeOwnerBroadcast.senderName ? `${activeOwnerBroadcast.senderName}: ` : ''}
                {activeOwnerBroadcast.message}
              </span>
            </div>
            <button
              type="button"
              onClick={() => activeOwnerBroadcast?.id && setDismissedBroadcastId(activeOwnerBroadcast.id)}
              aria-label="إغلاق التعميم"
              className="px-2 py-0.5 rounded-lg bg-amber-950/15 hover:bg-amber-950/25 text-slate-950 text-[11px] font-black shrink-0 cursor-pointer"
            >
              إغلاق ✕
            </button>
          </div>
        )}

      {/* 2. Main View Routing: Locked inside 100dvh viewport flex container so Header stays permanently pinned */}
      <main
        className={
          activeRoom
            ? "flex-1 min-h-0 w-full overflow-hidden overscroll-none"
            : "flex-1 min-h-0 w-full max-w-7xl mx-auto overflow-hidden overscroll-none"
        }
      >
        {/* Frozen Home Page Container (always mounted; hidden via CSS when inside a room, Ludo full-window, or another tab) */}
        <div className={!activeRoom && !isLudoFullWindowOpen && currentTab === 'home' ? 'h-full w-full overflow-y-auto overflow-x-hidden overscroll-contain pb-[calc(64px+env(safe-area-inset-bottom,0px))]' : 'hidden'}>
          <SectionErrorBoundary sectionName="الصفحة الرئيسية والمنتدى">
            <RoomsView
              rooms={rooms}
              currentUser={currentUser}
              onlineUsers={trulyOnlineUsers}
              onSelectRoom={handleSelectRoom}
              onOpenPrivateChatWith={handleOpenPrivateChatWith}
              onOpenUserProfile={(u) => setSelectedProfileUser(u)}
              onOpenWallet={openWallet}
              onOpenVip={openVip}
              onOpenLeaderboard={openLeaderboard}
              onOpenMissions={openMissions}
              totalActiveUsersCount={trulyOnlineUsers.length}
              registeredUsersCount={authoritativeRegisteredCount}
              cumulativeVisitorsCount={cumulativeVisitorsCount}
              ludoPanel={!isLudoFullWindowOpen ? (
                <LudoGamePanel
                  currentUser={currentUser}
                  allOnlineUsers={trulyOnlineUsers}
                  onUpdateCoins={(coins) => handleUpdateUserBalance(coins, currentUser.earningsEgp)}
                  onOpenWallet={openWallet}
                  externalLudoMatchRef={acceptedLudoMatchRef}
                  onConsumeExternalLudoMatchRef={() => setAcceptedLudoMatchRef(null)}
                  externalQuickInviteUser={quickLudoInviteUser}
                  onConsumeExternalQuickInviteUser={() => setQuickLudoInviteUser(null)}
                  externalStartRequest={pendingLudoStartRequest}
                  onConsumeExternalStartRequest={() => setPendingLudoStartRequest(null)}
                  onOpenPrivateMessages={openMessagesDrawer}
                  unreadPrivateCount={totalUnreadMessagesCount}
                  onOpenUserProfile={(u) => setSelectedProfileUser(u)}
                  onInviteCreatedRoom={(ref) => registerWatchedLudoRoom(ref.hostId, ref.matchId)}
                  reconcileEpoch={reconcileEpoch}
                />
              ) : null}
              onOpenOnlineUsers={openOnlineUsers}
              onOpenAllMembers={() => {
                closeAllModals();
                setIsAllMembersOpen(true);
              }}
              onClaimSharedRewardCoins={handleClaimSharedRewardCoins}
              onShareForumPost={handleShareForumPostToPrivateChat}
              unreadForumNotifsCount={unreadForumNotificationsCount}
              unreadStoryNotifsCount={unreadStoryNotificationsCount}
              onOpenNotifications={openNotifications}
              onOpenCreateTextRoom={handleOpenCreateTextRoom}
              onOpenCreateVoiceRoom={handleOpenCreateVoiceRoom}
              onRequestJoinRoom={handleRequestJoinRoomFromCard}
              onCloseRoom={handleCloseRoom}
              onOpenRadio={openRadio}
              isRadioPlaying={isRadioPlaying}
              pendingForumJump={pendingForumJump}
              onConsumeForumJump={() => setPendingForumJump(null)}
              pendingStoryJump={pendingStoryJump}
              onConsumeStoryJump={() => setPendingStoryJump(null)}
              roomUnreadCounts={publicRoomUnreadCounts}
              unreadGeneralMessagesCount={publicRoomUnreadCounts['room_egypt'] || 0}
              allUsers={allRegisteredUsers}
              friendsList={liveFriendsList}
              reconcileEpoch={reconcileEpoch}
              activeOwnerBroadcast={
                activeOwnerBroadcast?.id && activeOwnerBroadcast.id !== dismissedBroadcastId
                  ? activeOwnerBroadcast
                  : null
              }
              onDismissOwnerBroadcast={() =>
                activeOwnerBroadcast?.id && setDismissedBroadcastId(activeOwnerBroadcast.id)
              }
            />
          </SectionErrorBoundary>
        </div>

          {activeRoom ? (
            <SectionErrorBoundary sectionName="الغرفة المباشرة">
              <RoomActiveView
                room={{
                  ...activeRoom,
                  activeUsers: roomActiveCount,
                  visitorsCount: Math.max(0, cumulativeVisitorsCount).toLocaleString()
                }}
              currentUser={currentUser}
              messages={activeRoomMessages}
              onBack={() => handleLeaveRoom(activeRoom)}
              onSendMessage={handleSendMessage}
              onOpenGiftModal={() => {
                setGiftRecipientUser(null);
                setIsGiftModalOpen(true);
              }}
              onUpdateSpeakers={handleUpdateSpeakers}
              onUpdateRoomBackground={(theme) => handleUpdateRoomBackground(activeRoom.id, theme)}
              onUpdateRoomLock={(locked) => handleUpdateRoomLock(activeRoom.id, locked)}
              onOpenUserProfile={(u) => setSelectedProfileUser(u)}
              onOpenPrivateChatWith={handleOpenPrivateChatWith}
              onOpenMessagesDrawer={openMessagesDrawer}
              onOpenLudo={() => {
                closeAllModals();
                setActiveRoom(null);
                setPendingLudoStartRequest({ type: 'bot', playerCount: 2, wager: 0 });
                setIsLudoFullWindowOpen(true);
              }}
              unreadPrivateCount={totalUnreadMessagesCount}
              pendingFriendRequestsCount={unreadFriendRequestsCount}
              unreadNotificationsCount={unreadNotificationsCount}
              onOpenFriendRequests={openFriendRequests}
              onOpenNotifications={openNotifications}
              isDarkMode={isDarkMode}
              onSendGiftToUser={handleSendGiftToUser}
              onOpenOnlineUsers={openOnlineUsers}
              onUpdateUser={(updated) => {
                const merged = { ...currentUserRef.current, ...updated };
                setCurrentUser(merged);
                saveCompactUserToStorage(merged);
                applyUserPatchGlobally(merged.id, updated);
                propagateUserIdentityAcrossApp(merged).catch(() => {});
              }}
              onOpenWallet={() => {
                setIsGiftModalOpen(false);
                openWallet();
              }}
              onTriggerGiftCelebration={triggerGiftCelebration}
              onLoadOlderMessages={handleLoadOlderRoomMessages}
              hasMoreOlderMessages={hasMoreRoomMessages}
              isLoadingOlderMessages={isLoadingOlderRoomMsgs}
                onCloseRoom={handleCloseRoom}
                onlineUsersList={trulyOnlineUsers}
              />
            </SectionErrorBoundary>
          ) : isLudoFullWindowOpen ? (
            <div className="h-full w-full overflow-hidden flex flex-col bg-[#061b48]">
              <SectionErrorBoundary sectionName="لعبة اللودو">
                <LudoGamePanel
                  fullWindow
                  onCloseWindow={() => setIsLudoFullWindowOpen(false)}
                  currentUser={currentUser}
                  allOnlineUsers={trulyOnlineUsers}
                  onUpdateCoins={(coins) => handleUpdateUserBalance(coins, currentUser.earningsEgp)}
                  onOpenWallet={openWallet}
                  externalLudoMatchRef={acceptedLudoMatchRef}
                  onConsumeExternalLudoMatchRef={() => setAcceptedLudoMatchRef(null)}
                  externalQuickInviteUser={quickLudoInviteUser}
                  onConsumeExternalQuickInviteUser={() => setQuickLudoInviteUser(null)}
                  externalStartRequest={pendingLudoStartRequest}
                  onConsumeExternalStartRequest={() => setPendingLudoStartRequest(null)}
                  onOpenPrivateMessages={openMessagesDrawer}
                  unreadPrivateCount={totalUnreadMessagesCount}
                  onOpenUserProfile={(u) => setSelectedProfileUser(u)}
                  onInviteCreatedRoom={(ref) => registerWatchedLudoRoom(ref.hostId, ref.matchId)}
                  reconcileEpoch={reconcileEpoch}
                />
              </SectionErrorBoundary>
            </div>
          ) : (
            <>
              {currentTab === 'chat' && (
                <SectionErrorBoundary sectionName="الرسائل الخاصة">
                  <PrivateChatView
                  currentUser={currentUser}
                  onOpenWallet={openWallet}
                  targetUser={targetChatUser}
                  onClearTargetUser={() => {
                    setTargetChatUser(null);
                    activePrivatePeerIdRef.current = null;
                    setIsInsidePrivateChat(false);
                  }}
                  globalOnlineUsers={trulyOnlineUsers}
                  allRegisteredUsers={allRegisteredUsers}
                  onChatActiveChange={setIsInsidePrivateChat}
                  onActiveContactIdChange={handleActivePrivatePeerChange}
                  onOpenUserProfile={(u) => setSelectedProfileUser(u)}
                  onUpdateUser={(updated) => {
                    const merged = { ...currentUserRef.current, ...updated };
                    setCurrentUser(merged);
                    saveCompactUserToStorage(merged);
                    applyUserPatchGlobally(merged.id, updated);
                    propagateUserIdentityAcrossApp(merged).catch(() => {});
                  }}
                  onPromptRegister={openExclusiveAuthModal}
                  unreadBySender={unreadCountsBySenderId}
                  unreadMessagesBySender={unreadMessagesBySender}
                  onMarkSenderRead={clearUnreadForSender}
                  onClearAllUnreadMessages={clearAllUnreadMessages}
                  prefilledDraft={privateChatDraft}
                  onClearPrefilledDraft={() => setPrivateChatDraft(null)}
                  onTriggerGiftCelebration={triggerGiftCelebration}
                  reconcileEpoch={reconcileEpoch}
                />
                </SectionErrorBoundary>
              )}

              {currentTab === 'games' && (
                <div className="h-full w-full overflow-y-auto overflow-x-hidden overscroll-contain pb-[calc(64px+env(safe-area-inset-bottom,0px))]">
                  <GamesView
                    currentUser={currentUser}
                    allOnlineUsers={trulyOnlineUsers}
                    onUpdateCoins={(coins) => handleUpdateUserBalance(coins, currentUser.earningsEgp)}
                    onOpenWallet={openWallet}
                    externalAcceptedChallenge={acceptedGameChallenge}
                    onConsumeExternalChallenge={() => setAcceptedGameChallenge(null)}
                    externalLudoMatchRef={acceptedLudoMatchRef}
                    onConsumeExternalLudoMatchRef={() => setAcceptedLudoMatchRef(null)}
                    externalQuickInviteUser={quickLudoInviteUser}
                    onConsumeExternalQuickInviteUser={() => setQuickLudoInviteUser(null)}
                    onOpenLudoFullWindow={() => setIsLudoFullWindowOpen(true)}
                    onOpenRandomLudoMatch={(ref) => {
                      setAcceptedLudoMatchRef(ref);
                      closeAllModals();
                      setActiveRoom(null);
                      setIsLudoFullWindowOpen(true);
                    }}
                    onLaunchLudo={(req) => {
                      if (req.type === 'invite_user') {
                        const target = req.targetUser;
                        if (!target?.id || target.id === currentUserRef.current.id) return;
                        createAndSendPendingLudoInvite({
                          hostUser: currentUserRef.current,
                          targetUser: target,
                          playerCount: req.playerCount,
                          wager: req.wager,
                        })
                          .then((roomId) => {
                            if (roomId) {
                              registerWatchedLudoRoom(currentUserRef.current.id, roomId);
                            }
                            toast.success('تم إرسال دعوة اللودو', {
                              description: `إلى ${target.name} — ستفتح اللعبة فور قبوله 🎲`,
                            });
                          })
                          .catch(() => {
                            toast.error('تعذر إرسال دعوة اللودو، حاول مرة أخرى');
                          });
                        return;
                      }
                      if (req.type === 'online_lobby') {
                        toast.info('اضغط على زر الدعوة لاختيار صديق متصل — ستفتح اللعبة فور قبوله 🎲');
                        return;
                      }
                      setPendingLudoStartRequest(req);
                      closeAllModals();
                      setActiveRoom(null);
                      setIsLudoFullWindowOpen(true);
                    }}
                  />
                </div>
              )}

              {currentTab === 'profile' && (
                <div className="h-full w-full overflow-y-auto overflow-x-hidden overscroll-contain pb-[calc(64px+env(safe-area-inset-bottom,0px))]">
                  <ProfileView
                    currentUser={currentUser}
                    onUpdateUser={(updated) => {
                      const merged = { ...currentUserRef.current, ...updated };
                      setCurrentUser(merged);
                      saveCompactUserToStorage(merged);
                      applyUserPatchGlobally(merged.id, updated);
                      propagateUserIdentityAcrossApp(merged).catch(() => {});
                    }}
                    onOpenWallet={openWallet}
                    onOpenVip={openVip}
                    onOpenSettings={openSettings}
                    onLogout={handleLogout}
                    openToSupport={openSupportRequested}
                    onConsumeSupportScroll={() => setOpenSupportRequested(false)}
                  />
                </div>
              )}
            </>
          )}
      </main>

      {/* 3. Bottom Navigation Bar - Hidden inside active room, full-window Ludo, OR active 1-on-1 private chat */}
      {!activeRoom && !isLudoFullWindowOpen && !isPrivateChatDrawerOpen && (!isInsidePrivateChat || currentTab !== 'chat') && (
        <BottomNav
          currentTab={isPrivateChatDrawerOpen ? 'chat' : currentTab}
          onTabChange={handleBottomTabChange}
          unreadChatsCount={totalUnreadMessagesCount}
        />
      )}

      {/* 4. Fullscreen Luxury Gift Overlay */}
      <FullscreenGiftOverlay
        gift={activeFullscreenGift?.gift || null}
        senderName={activeFullscreenGift?.senderName || ''}
        recipientName={activeFullscreenGift?.recipientName || ''}
        replayKey={activeFullscreenGift?.replayKey || 0}
        onDismiss={() => setActiveFullscreenGift(null)}
      />

      {/* 5. Modals */}
      <LuxuryGiftModal
        isOpen={isGiftModalOpen}
        onClose={() => {
          setIsGiftModalOpen(false);
          setGiftRecipientUser(null);
        }}
        currentUser={currentUser}
        speakers={activeRoom?.speakers || []}
        roomUsers={roomActiveUsers}
        preselectedRecipient={giftRecipientUser}
        onSendGift={handleSendGift}
        onOpenWallet={() => {
          setIsGiftModalOpen(false);
          setGiftRecipientUser(null);
          openWallet();
        }}
      />

      <WalletModal
        isOpen={isWalletOpen}
        onClose={() => setIsWalletOpen(false)}
        currentUser={currentUser}
        onUpdateUserBalance={handleUpdateUserBalance}
        currency={currency}
      />

      <VipUpgradeModal
        isOpen={isVipOpen}
        onClose={() => setIsVipOpen(false)}
        currentUser={currentUser}
        onUpgradeTier={handleUpgradeTier}
        onOpenWallet={() => {
          setIsVipOpen(false);
          openWallet();
        }}
      />

      <NotificationsModal
        isOpen={isNotificationsOpen}
        onClose={closeNotifications}
        onOpenWallet={openWallet}
        realtimeNotifications={bellNotifications}
        onMarkAsRead={markNotificationRead}
        onMarkAllAsRead={markAllNotificationsRead}
        onDeleteNotification={handleDeleteNotification}
        onClearAllNotifications={handleClearAllNotifications}
        unreadCount={unreadNotificationsCount}
        highlightedUnreadIds={recentlyViewedUnreadIds}
        notificationBgPresetId={readSavedNotificationBgPresetId(currentUser)}
        onNotificationClick={handleBellNotificationClick}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        currentUser={currentUser}
        onUpdateUser={(updated) => {
          const merged = { ...currentUserRef.current, ...updated };
          setCurrentUser(merged);
          saveCompactUserToStorage(merged);
          applyUserPatchGlobally(merged.id, updated);
          propagateUserIdentityAcrossApp(merged).catch(() => {});
        }}
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
        onOpenWallpapers={() => setIsWallpapersModalOpen(true)}
        onLogout={handleLogout}
        initialSection={settingsSection}
      />

      <ChatWallpapersModal
        isOpen={isWallpapersModalOpen}
        onClose={() => setIsWallpapersModalOpen(false)}
        currentUser={currentUser}
        onUpdateUser={(updated) => {
          const merged = { ...currentUserRef.current, ...updated };
          setCurrentUser(merged);
          saveCompactUserToStorage(merged);
          applyUserPatchGlobally(merged.id, updated);
          propagateUserIdentityAcrossApp(merged).catch(() => {});
        }}
        onOpenWallet={openWallet}
      />

      {/* Online Users List Side Drawer with real presence occupants */}
      <OnlineUsersModal
        isOpen={isOnlineUsersOpen}
        onClose={() => setIsOnlineUsersOpen(false)}
        currentUser={currentUser}
        roomTitle={activeRoom?.title}
        roomUsers={roomActiveUsers}
        allActiveUsers={trulyOnlineUsers}
        allRegisteredUsers={allRegisteredUsers}
        onSelectUserForProfile={(user) => {
          setIsOnlineUsersOpen(false);
          setSelectedProfileUser(user);
        }}
        onInviteToMic={handleInviteUserToMic}
        onOpenPrivateChatWith={handleOpenPrivateChatWith}
        onInviteToLudo={(target) => {
          if (!target?.id || target.id === currentUserRef.current.id) return;
          setIsOnlineUsersOpen(false);
          createAndSendPendingLudoInvite({
            hostUser: currentUserRef.current,
            targetUser: target,
            playerCount: 2,
            wager: 0,
          })
            .then((roomId) => {
              if (roomId) {
                registerWatchedLudoRoom(currentUserRef.current.id, roomId);
              }
              toast.success('تم إرسال دعوة اللودو', {
                description: `إلى ${target.name} — ستفتح اللعبة فور قبوله 🎲`,
              });
            })
            .catch(() => {
              toast.error('تعذر إرسال دعوة اللودو، حاول مرة أخرى');
            });
        }}
      />

      {/* Paid Members Directory Modal (Active VIP & Staff ranks matching "إجمالي الأعضاء") */}
      <AllMembersModal
        isOpen={isAllMembersOpen}
        onClose={() => setIsAllMembersOpen(false)}
        allUsers={paidRegisteredUsers}
        onlineUsers={trulyOnlineUsers}
        registeredUsersCount={authoritativeRegisteredCount}
        hasLoadedUsers={hasLoadedUsersDirectory}
        currentUser={currentUser}
        onSelectUser={(user) => setSelectedProfileUser(user)}
      />

      {/* Private Messages & Friends Side Drawer (Full Width on Mobile) */}
      <AnimatePresence>
        {isPrivateChatDrawerOpen && (
          <motion.div
            dir="rtl"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => {
              activePrivatePeerIdRef.current = null;
              setIsInsidePrivateChat(false);
              setTargetChatUser(null);
              setIsPrivateChatDrawerOpen(false);
            }}
            className="fixed inset-0 z-[195] flex justify-end bg-slate-900/45 backdrop-blur-sm"
          >
            <motion.div
              initial={{ x: '-100%', opacity: 0.8 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '-100%', opacity: 0.8 }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              onClick={(e) => e.stopPropagation()}
              className="h-full w-full sm:max-w-[420px] bg-white dark:bg-slate-900 sm:border-r border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
            >
              <SectionErrorBoundary sectionName="الرسائل الخاصة">
                <PrivateChatView
                  isDrawer
                  onCloseDrawer={() => {
                    activePrivatePeerIdRef.current = null;
                    setIsInsidePrivateChat(false);
                    setTargetChatUser(null);
                    setIsPrivateChatDrawerOpen(false);
                  }}
                  currentUser={currentUser}
                  onOpenWallet={openWallet}
                  targetUser={targetChatUser}
                  onClearTargetUser={() => {
                    setTargetChatUser(null);
                    activePrivatePeerIdRef.current = null;
                    setIsInsidePrivateChat(false);
                  }}
                  globalOnlineUsers={trulyOnlineUsers}
                  allRegisteredUsers={allRegisteredUsers}
                  onChatActiveChange={setIsInsidePrivateChat}
                  onActiveContactIdChange={handleActivePrivatePeerChange}
                  onOpenUserProfile={(u) => {
                    setIsPrivateChatDrawerOpen(false);
                    setSelectedProfileUser(u);
                  }}
                  onUpdateUser={(updated) => {
                    const merged = { ...currentUserRef.current, ...updated };
                    setCurrentUser(merged);
                    saveCompactUserToStorage(merged);
                    applyUserPatchGlobally(merged.id, updated);
                    propagateUserIdentityAcrossApp(merged).catch(() => {});
                  }}
                  onPromptRegister={() => {
                    setIsPrivateChatDrawerOpen(false);
                    openExclusiveAuthModal();
                  }}
                  unreadBySender={unreadCountsBySenderId}
                  unreadMessagesBySender={unreadMessagesBySender}
                  onMarkSenderRead={clearUnreadForSender}
                  onClearAllUnreadMessages={clearAllUnreadMessages}
                  prefilledDraft={privateChatDraft}
                  onClearPrefilledDraft={() => setPrivateChatDraft(null)}
                  onTriggerGiftCelebration={triggerGiftCelebration}
                  reconcileEpoch={reconcileEpoch}
                />
              </SectionErrorBoundary>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* User Profile Card Modal with Friend Request & Earned Badges */}
      <UserProfileModal
        user={selectedProfileUser}
        currentUser={currentUser}
        onlineUsers={trulyOnlineUsers}
        allRegisteredUsers={allRegisteredUsers}
        onClose={() => setSelectedProfileUser(null)}
        onOpenPrivateChatWith={handleOpenPrivateChatWith}
        onSendGiftToUser={handleSendGiftToUser}
        onInviteToLudo={(target) => {
          if (!target?.id || target.id === currentUserRef.current.id) return;
          closeAllModals();
          setActiveRoom(null);
          setCurrentTab('games');
          createAndSendPendingLudoInvite({
            hostUser: currentUserRef.current,
            targetUser: target,
            playerCount: 2,
            wager: 0,
          })
            .then((roomId) => {
              if (roomId) {
                registerWatchedLudoRoom(currentUserRef.current.id, roomId);
              }
              toast.success('تم إرسال دعوة اللودو', {
                description: `إلى ${target.name} — ستفتح اللعبة فور قبوله 🎲`,
              });
            })
            .catch(() => {
              toast.error('تعذر إرسال دعوة اللودو، حاول مرة أخرى');
            });
        }}
        onAvatarChanged={handleAvatarChanged}
        onOpenVip={openVip}
      />

      {/* Friend Requests Modal */}
      <FriendRequestsModal
        isOpen={isFriendRequestsOpen}
        onClose={() => setIsFriendRequestsOpen(false)}
        requests={pendingFriendRequests}
        onAccept={handleAcceptFriendRequest}
        onDecline={handleDeclineFriendRequest}
      />

      {/* Music & Radio Stations Modal */}
      <MusicRadioModal
        isOpen={isRadioModalOpen}
        onClose={() => setIsRadioModalOpen(false)}
      />

      {/* Persistent Global Mini FM Radio Bar (isolated so radio events never re-render App/Home) */}
      <FloatingMiniRadioBar
        isInsideRoom={Boolean(activeRoom)}
        isRadioModalOpen={isRadioModalOpen}
        isLudoOpen={isLudoFullWindowOpen}
        onOpenRadioModal={openRadio}
      />

      {/* Admin Control Panel Modal (Mounted lazily only when opened for fast Owner login) */}
      {isAdminOpen && (
        <SectionErrorBoundary sectionName="لوحة الإدارة" compact>
          <AdminControlPanelModal
            isOpen={isAdminOpen}
            onClose={() => setIsAdminOpen(false)}
            currentUser={currentUser}
            allUsers={allRegisteredUsers.length > 0 ? allRegisteredUsers : globalOnlineUsers}
            hasLoadedUsers={hasLoadedUsersDirectory}
            initialTab={adminInitialTab}
            pendingPaymentsCountExternal={ownerPendingSummary.pendingPaymentsCount}
            pendingReportsCountExternal={ownerPendingSummary.pendingReportsCount}
            registeredUsersCount={authoritativeRegisteredCount}
            cumulativeVisitorsCount={cumulativeVisitorsCount}
            onlineUsersCount={trulyOnlineUsers.length}
            onlineUsersList={trulyOnlineUsers}
            onUserModified={(updated) => {
              realtimeSocket.sendAdminAction(updated.id, updated);
              applyUserPatchGlobally(updated.id, updated);
            }}
          />
        </SectionErrorBoundary>
      )}

      {/* Daily Missions Modal (Hidden for Strict Site Owner) */}
      {!isUserAdminOrOwner(currentUser) && (
        <DailyMissionsModal
          isOpen={isDailyMissionsOpen}
          onClose={() => setIsDailyMissionsOpen(false)}
          missions={dailyMissions}
          onClaimReward={handleClaimMissionReward}
          currentUser={currentUser}
        />
      )}

      {/* Back / Exit Confirmation Modal strictly for Ludo & App */}
      {exitConfirmKind && (
        <div
          dir="rtl"
          onClick={(e) => {
            e.stopPropagation();
            setExitConfirmKind(null);
          }}
          className="fixed inset-0 z-[400] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl p-5 shadow-2xl space-y-4 text-right"
          >
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {exitConfirmKind === 'ludo' ? 'تأكيد الخروج من اللعبة' : 'تأكيد الخروج من التطبيق'}
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              {exitConfirmKind === 'ludo'
                ? 'هل تريد الخروج من لعبة اللودو فعلاً؟'
                : 'هل تريد الخروج من تطبيق شات مصر فعلاً؟'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const kind = exitConfirmKind;
                  setExitConfirmKind(null);
                  if (kind === 'ludo') {
                    setIsLudoFullWindowOpen(false);
                    setAcceptedLudoMatchRef(null);
                    setPendingLudoStartRequest(null);
                  } else if (kind === 'app') {
                    closeAllModals();
                    setActiveRoom(null);
                    setIsLudoFullWindowOpen(false);
                    setCurrentTab('home');
                    toast.info('نراك قريباً في شات مصر 👋');
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black transition cursor-pointer active:scale-95"
              >
                نعم، خروج
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExitConfirmKind(null);
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer active:scale-95"
              >
                إلغاء والبقاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Private Room Locked Prompt Modal (Requirement 7) */}
      <PrivateRoomPromptModal
        isOpen={isPrivatePromptOpen}
        onClose={() => {
          setIsPrivatePromptOpen(false);
          setPrivatePromptRoom(null);
        }}
        room={privatePromptRoom}
        currentUser={currentUser}
        onRequestJoin={handleRequestJoinPrivateRoom}
      />

      {/* Non-Google Guest / Starter-Perk Exhausted Membership Gate Modal */}
      {membershipGateModal && (
        <div
          dir="rtl"
          onClick={() => setMembershipGateModal(null)}
          className="fixed inset-0 z-[360] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl overflow-hidden bg-white dark:bg-slate-900 border border-purple-200 dark:border-amber-400/30 shadow-2xl text-right"
          >
            <div className="p-4 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] border-b border-purple-200/80 dark:border-amber-400/25 flex items-center justify-between gap-2 text-[#2A1747] dark:text-amber-50">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-white/80 dark:bg-white/10 border border-purple-200/80 dark:border-amber-300/30 flex items-center justify-center text-amber-500">
                  👑
                </span>
                <h3 className="text-sm font-black">{membershipGateModal.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setMembershipGateModal(null)}
                className="p-1.5 rounded-full bg-white/75 dark:bg-white/15 hover:bg-white dark:hover:bg-white/25 text-[#2A1747] dark:text-amber-50 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-relaxed">
                {membershipGateModal.subtitle}
              </p>
              <div className="flex items-center gap-2">
                {membershipGateModal.kind === 'guest_login' ? (
                  <button
                    type="button"
                    disabled={isGateGoogleSigningIn}
                    onClick={async () => {
                      if (isGateGoogleSigningIn) return;
                      setIsGateGoogleSigningIn(true);
                      try {
                        const res = await signInWithGoogle(currentUserRef.current);
                        if (res.success && res.user) {
                          localStorage.setItem('shat_masr_has_entered', 'true');
                          saveCompactUserToStorage(res.user);
                          syncUserProfileToFirebase(res.user).catch(() => {});
                          handleSwitchUser(res.user);
                          setMembershipGateModal(null);
                          toast.success('تم تسجيل الدخول بحساب Google بنجاح ✅');
                        } else {
                          setMembershipGateModal(null);
                          openExclusiveAuthModal();
                        }
                      } catch {
                        setMembershipGateModal(null);
                        openExclusiveAuthModal();
                      } finally {
                        setIsGateGoogleSigningIn(false);
                      }
                    }}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#F9D678] via-[#EAB338] to-[#C98515] text-[#2A1700] text-xs font-black shadow-md hover:brightness-105 transition cursor-pointer disabled:opacity-60"
                  >
                    {isGateGoogleSigningIn ? 'جاري التسجيل...' : 'سجل بجوجل الآن'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMembershipGateModal(null);
                      setIsVipOpen(true);
                    }}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#5B21B6] via-[#7C3AED] to-[#D97706] text-white text-xs font-black shadow-md hover:brightness-110 transition cursor-pointer"
                  >
                    شوف الرتب 👑
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMembershipGateModal(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        </div>
      )}


      {/* Top 10 Leaderboard (الكبار) Modal */}
      <LeaderboardModal
        isOpen={isLeaderboardOpen}
        onClose={() => setIsLeaderboardOpen(false)}
        currentUser={currentUser}
        onSelectUser={(u) => setSelectedProfileUser(u)}
      />

      {/* Consent Request Popup (Audio Call / Video Call / Send Image Approval + 5-min Cooldown) */}
      <ConsentRequestModal
        request={incomingConsentRequest}
        onRespond={(approved) => {
          if (incomingConsentRequest) {
            respondToConsentRequest(incomingConsentRequest, currentUser.name, approved);
            setIncomingConsentRequest(null);
          }
        }}
      />

      {/* Incoming WebRTC Call Modal */}
      {incomingCall && (
        <CallModal
          isOpen={Boolean(incomingCall)}
          onClose={() => setIncomingCall(null)}
          currentUser={currentUser}
          peerUser={incomingCall.peer}
          callType={incomingCall.callType}
          incomingMode
          incomingSignal={incomingCall.signal}
          onPromptRegister={() => {
            setIncomingCall(null);
            openExclusiveAuthModal();
          }}
        />
      )}

      {/* Dismissible Exclusive Features Auth Modal (Mandatory X Close Button) */}
      <WelcomeAuthModal
        isOpen={isWelcomeAuthOpen}
        allowClose={authModalMode === 'exclusive_auth'}
        onClose={() => {
          setIsWelcomeAuthOpen(false);
        }}
        currentUser={currentUser}
        onOpenPhoneAuth={() => setIsPhoneAuthOpen(true)}
        onUserAuthenticated={(u) => {
          localStorage.setItem('shat_masr_has_entered', 'true');
          handleSwitchUser(u);
          setIsWelcomeAuthOpen(false);
          requestPushNotificationPermission().catch(() => {});
        }}
      />

      {/* Phone OTP Authentication Modal */}
      <PhoneAuthModal
        isOpen={isPhoneAuthOpen}
        onClose={() => setIsPhoneAuthOpen(false)}
        currentUser={currentUser}
        onUserVerified={(verifiedUser) => {
          localStorage.setItem('shat_masr_has_entered', 'true');
          handleSwitchUser(verifiedUser);
        }}
      />

      {/* Logout Confirmation Modal */}
      {isLogoutModalOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-sm animate-in fade-in" dir="rtl">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-3xl p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center mx-auto text-2xl text-rose-500">
              🚪
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">هل أنت متأكد من أنك تريد المغادرة؟</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                سيتم إنهاء جلستك الحالية والعودة لشاشة البداية والترحيب.
              </p>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={confirmLogout}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-lg shadow-rose-500/20 transition active:scale-95 cursor-pointer"
              >
                نعم، تسجيل الخروج
              </button>
              <button
                type="button"
                onClick={() => setIsLogoutModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition active:scale-95 cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIP Activation Celebration Fireworks Modal */}
      {vipCelebrationRankName && (
        <div
          dir="rtl"
          onClick={() => setVipCelebrationRankName(null)}
          className="fixed inset-0 z-[410] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border-2 border-amber-400 rounded-3xl p-6 text-center space-y-4 shadow-2xl"
          >
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-purple-600 text-white flex items-center justify-center mx-auto shadow-lg">
              <Crown className="w-9 h-9" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-black text-slate-900 dark:text-amber-100">
                مبروك بقيت VIP {vipCelebrationRankName}! 🎉
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                تم تفعيل رتبتك الجديدة وإضافة الكوينز المجانية بنجاح. استمتع بجميع المميزات الحصرية في شات مصر!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setVipCelebrationRankName(null)}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-purple-600 text-white text-xs font-black shadow-md cursor-pointer"
            >
              ابدأ الاستمتاع بالمميزات ✨
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
