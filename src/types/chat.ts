export type UserRole =
  | 'owner'
  | 'admin'
  | 'vip_diamond'
  | 'vip_gold'
  | 'vip_silver'
  | 'vip_bronze'
  | 'member'
  | 'guest';

export interface User {
  id: string;
  name: string;
  username: string;
  avatar: string;
  bio: string;
  country: string;
  countryFlag: string;
  role: UserRole;
  coins: number;
  earningsEgp: number;
  earningsUsd: number;
  vipBadge: string;
  frameStyle: string;
  profileWallpaper: string;
  fontPreference: 'cairo' | 'tajawal' | 'amiri';
  isOnline: boolean;
  status: 'online' | 'busy' | 'dnd' | 'away' | 'in_mic' | 'offline';
  lastSeen?: number;
  currentRoom?: string | null;
  joinedAt: string;
  gender: 'male' | 'female';
  age?: number;
  level: number;
  likesReceived: number;
  giftsReceivedCount: number;
  allowPrivateMessages?: boolean;
  isBanned?: boolean;
  bannedUntil?: number | null;
  banReason?: string;
  isMuted?: boolean;
  badges?: string[];
  ratingPoints?: number;
  totalGiftsSent?: number;
  totalTimeMinutes?: number;
  phoneNumber?: string;
  isPhoneVerified?: boolean;
  email?: string;
  isEmailVerified?: boolean;
  chatWallpaper?: string;
  unlockedWallpapers?: string[];
  isGuest?: boolean;
  sessionId?: string;
  profileBanner?: string;
  favoriteMusicUrl?: string;
  verified?: boolean;
  zodiacSign?: string;
  profileVisitsCount?: number;
  dataSaverMode?: boolean;
  muteJoinNotices?: boolean;
  notificationBgPreset?: string;
  xp?: number;
  vipStartedAt?: number;
  vipExpiresAt?: number;
  vipActiveUntil?: number;
  vipDurationDays?: number;
  notificationPrefs?: {
    directMessages: boolean;
    gifts: boolean;
  };
  hasCustomName?: boolean;
  hasCustomAvatar?: boolean;
  googleDisplayName?: string;
  googlePhotoURL?: string;
  authProvider?: 'google' | 'guest' | 'phone';
  roomsCreatedCount?: number;
  blockedUsers?: string[];
  warningsCount?: number;
  mutedUntil?: number | null;
  muteReason?: string;
  streakDays?: number;
  lastLoginDateKey?: string;
  referredBy?: string;
  currentPage?: string | null;
  rank?: string;
  nameColor?: string;
  kickedAt?: number;
  kickReason?: string;
}

export interface ChatWallpaper {
  id: string;
  name: string;
  description: string;
  thumbnail: string;
  style: {
    backgroundImage?: string;
    backgroundSize?: string;
    backgroundPosition?: string;
    backgroundRepeat?: string;
    backgroundColor?: string;
    filter?: string;
  };
  priceCoins: number;
  isPremium: boolean;
  tag: string;
}

export interface Friend {
  id: string;
  friendId: string;
  name: string;
  avatar: string;
  countryFlag?: string;
  role?: string;
  vipBadge?: string;
  bio?: string;
  isOnline?: boolean;
  status?: User['status'];
  addedAt?: number;
}

export interface FriendRequest {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  receiverId: string;
  fromUid?: string;
  fromId?: string;
  fromName?: string;
  fromPhoto?: string;
  fromAvatar?: string;
  toUid?: string;
  toId?: string;
  timestamp?: number;
  createdAt: number;
  status: 'pending' | 'accepted' | 'declined';
}

export interface SpeakerSeat {
  seatId: number;
  user: User | null;
  isMuted: boolean;
  isTalking: boolean;
  isVideo: boolean;
}

export type RoomCategory = 
  | 'all'
  | 'general' 
  | 'religious' 
  | 'egypt' 
  | 'gulf' 
  | 'maghreb' 
  | 'sham' 
  | 'games' 
  | 'music' 
  | 'live_audio'
  | 'member_rooms';

export interface Room {
  id: string;
  name?: string;
  title: string;
  description: string;
  subtext: string;
  category: RoomCategory;
  type?: 'voice' | 'text' | 'live_audio';
  roomType?: 'voice' | 'text_only' | 'live_audio';
  icon: string;
  iconBg: string;
  activeUsers: number;
  visitorsCount: string;
  isLive: boolean;
  isLiveBroadcasting?: boolean;
  isVoiceActive: boolean;
  accentGradient: string;
  speakers: SpeakerSeat[];
  moderators: string[];
  pinnedAnnouncement?: string;
  pinnedMessage?: {
    id: string;
    senderId?: string;
    senderName: string;
    content: string;
    pinnedBy?: string;
    pinnedAt?: number;
  };
  bannedUserIds?: string[];
  mutedUserIds?: string[];
  raisedHandUserIds?: string[];
  isPrivate?: boolean;
  isPublic?: boolean;
  isLocked?: boolean;
  isClosed?: boolean;
  closedAt?: number;
  closedBy?: string;
  requiresApproval?: boolean;
  ownerId?: string;
  hostId?: string;
  backgroundTheme?: string;
  coverImage?: string;
  imageUrl?: string;
  createdAt?: number;
  cameraAllowedUserIds?: string[];
  allowedUserIds?: string[];
  joinRequests?: { userId: string; userName: string; userAvatar?: string; requestedAt: number }[];
  cameraRequests?: { userId: string; userName: string; requestedAt: number }[];
  lastMessage?: {
    senderName: string;
    content: string;
    type?: string;
    timestamp: number;
  };
}

export interface DailyMission {
  id: string;
  title: string;
  description: string;
  icon: string;
  rewardCoins: number;
  currentProgress: number;
  targetProgress: number;
  isCompleted: boolean;
  isClaimed: boolean;
}

export interface GiftItem {
  id: string;
  name: string;
  icon: string;
  cost: number;
  animation: 'lion' | 'car' | 'cairo_tower' | 'crown' | 'rocket' | 'rose' | 'coffee' | 'diamond';
  bannerText: string;
  category?: 'luxury' | 'interactive';
  giftTag?: 'economy' | 'romantic' | 'royal' | 'interactive';
  effectType?: 'roses' | 'fireworks' | 'gold_rain' | 'hearts';
}

export interface Message {
  id: string;
  roomId?: string;
  recipientId?: string;
  userId?: string;
  userName?: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  senderRole: UserRole;
  senderVipBadge: string;
  senderVerified?: boolean;
  senderFont?: string;
  badges?: string[];
  type: 'text' | 'voice' | 'image' | 'video' | 'sticker' | 'gift' | 'system_welcome' | 'quick_phrase' | 'private' | 'coins_transfer' | 'join';
  isPrivate?: boolean;
  content: string;
  text?: string;
  audioDuration?: number;
  audioUrl?: string;
  voiceUrl?: string;
  imageUrl?: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  stickerId?: string;
  stickerEmoji?: string;
  stickerLabel?: string;
  stickerAnimation?: string;
  stickerUrl?: string;
  gift?: {
    giftId: string;
    name: string;
    icon: string;
    cost: number;
    recipientName: string;
  };
  replyTo?: {
    id: string;
    messageId?: string;
    senderId?: string;
    senderName: string;
    content: string;
    text?: string;
    type?: string;
  };
  expiresAt?: number;
  createdAt?: number;
  timestamp: number;
  tempId?: string;
  clientId?: string;
  uploadProgress?: number;
  status: 'sent' | 'delivered' | 'seen' | 'read' | 'pending' | 'pending_offline' | 'failed';
  isHighlighted?: boolean;
  highlightColor?: 'sky' | 'amber' | 'rose' | 'emerald';
  likes?: number;
  reactions?: { [emoji: string]: number };
  userReactions?: { [userId: string]: string };
  reactionUsers?: { [emoji: string]: string[] };
  hiddenFor?: Record<string, boolean>;
}

export interface WhatsAppGroupMember {
  id: string;
  name: string;
  avatar?: string;
  role?: UserRole;
  joinedAt: number;
}

export interface WhatsAppGroup {
  id: string;
  name: string;
  description?: string;
  avatarUrl?: string;
  creatorId: string;
  creatorName?: string;
  admins: Record<string, boolean>;
  members: Record<string, WhatsAppGroupMember>;
  createdAt: number;
  lastMessage?: string;
  lastSenderName?: string;
  lastTimestamp?: number;
  lastReadBy?: Record<string, number>;
}

export interface GroupMessage {
  id: string;
  groupId: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  senderRole?: UserRole;
  senderVipBadge?: string;
  type: 'text' | 'image' | 'sticker' | 'system';
  content: string;
  mediaUrl?: string;
  replyTo?: {
    id: string;
    senderId?: string;
    senderName: string;
    content: string;
  };
  reactions?: { [emoji: string]: number };
  userReactions?: { [userId: string]: string };
  hiddenFor?: Record<string, boolean>;
  createdAt: number;
}

export interface ForumComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorRole?: UserRole;
  authorVipBadge?: string;
  authorVerified?: boolean;
  text: string;
  createdAt: number;
}

export interface ForumLikeUserSummary {
  id: string;
  name: string;
  avatar: string;
  countryFlag?: string;
  role?: UserRole;
  vipBadge?: string;
  gender?: 'male' | 'female';
}

export interface ForumPost {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorGender?: 'male' | 'female';
  authorCountryFlag?: string;
  authorVipBadge?: string;
  authorRole?: UserRole;
  authorVerified?: boolean;
  text: string;
  imageUrl?: string;
  isPinned?: boolean;
  pinnedAt?: number;
  pinnedBy?: string;
  likedBy: string[];
  likedUsers?: Record<string, ForumLikeUserSummary>;
  likesCount: number;
  commentsCount: number;
  viewsCount?: number;
  viewedBy?: string[];
  viewers?: Record<string, { id: string; userId?: string; name: string; avatar?: string; viewedAt: number }>;
  mentions?: string[];
  createdAt: number;
}

export interface StoryItem {
  id: string;
  userId: string;
  userName: string;
  userAvatar: string;
  userRole?: UserRole;
  userVipBadge?: string;
  userVerified?: boolean;
  mediaType: 'image' | 'text';
  imageUrl?: string;
  caption: string;
  bgGradient?: string;
  musicTrackId?: string;
  musicUrl?: string;
  musicTitle?: string;
  createdAt: number;
  expiresAt: number;
  likedBy?: string[];
  likedUsers?: Record<string, ForumLikeUserSummary>;
  likesCount?: number;
  commentsCount?: number;
  viewsCount?: number;
  viewers?: Record<string, { id: string; userId?: string; name: string; avatar?: string; viewedAt: number }>;
}

export interface StoryComment {
  id: string;
  storyId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorRole?: UserRole;
  authorVipBadge?: string;
  authorVerified?: boolean;
  text: string;
  createdAt: number;
}

export interface BackupSnapshot {
  id: string;
  dateKey: string;
  createdAt: number;
  createdBy: string;
  usersCount: number;
  roomsCount: number;
  postsCount: number;
  usersData?: any[];
  roomsData?: any[];
  notes?: string;
}

export interface SharedRoomMission {
  id: string;
  dateKey: string;
  title: string;
  description: string;
  icon: string;
  currentProgress: number;
  targetProgress: number;
  rewardCoins: number;
  rewardVipLabel?: string;
  contributors: string[];
  claimedBy: string[];
  updatedAt: number;
}

export interface UserReport {
  id: string;
  reporterId: string;
  reporterName: string;
  reportedUserId: string;
  reportedUserName: string;
  reason: string;
  details?: string;
  contextType?: 'room' | 'dm' | 'profile' | 'forum';
  contextId?: string;
  status?: 'pending' | 'reviewed' | 'dismissed';
  timestamp: number;
  createdAt?: number;
}

export interface RadioStation {
  id: string;
  name: string;
  category: string;
  icon: string;
  description: string;
  streamUrl: string;
  artist: string;
}

export interface VipTier {
  id: string;
  name: string;
  badge: string;
  tagline: string;
  priceEgp: number;
  priceUsd: number;
  coinsBonus: number;
  durationDays?: number;
  gradient: string;
  badgeBg: string;
  perks: string[];
}

export interface TriviaQuestion {
  id: string;
  question: string;
  category: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  coinsReward: number;
}

export interface WithdrawalRequest {
  id: string;
  amountEgp: number;
  amountUsd: number;
  method: 'vodafone_cash' | 'instapay' | 'orange_cash' | 'etisalat_cash' | 'bank_transfer' | 'usdt';
  recipientDetails: string;
  date: string;
  status: 'pending' | 'completed' | 'processing';
  referenceId: string;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  avatar: string;
  flag: string;
  role: UserRole;
  badge: string;
  points: number;
  giftsCount: number;
  coinsEarned: number;
  rank: number;
}

export interface UnreadSenderSummary {
  senderId: string;
  senderName: string;
  senderAvatar: string;
  count: number;
  lastMessage: string;
  lastTimestamp: number;
}
