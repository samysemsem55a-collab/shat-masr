import { Message, User, FriendRequest } from '../types/chat';

type MessageCallback = (msg: Message) => void;
type HistoryCallback = (messages: Message[]) => void;
type PresenceCallback = (count: number, users: User[]) => void;
type GlobalPresenceCallback = (users: User[]) => void;
type ProfileCallback = (user: Partial<User>) => void;
type AdminEventCallback = (targetUserId: string, updates: Partial<User>) => void;
type FriendReqCallback = (req: FriendRequest) => void;
export type PrivateTypingCallback = (isTyping: boolean, senderName: string) => void;
export type RoomTypingCallback = (userId: string, userName: string, isTyping: boolean) => void;
export type AllRoomsTypingMap = Record<string, { id: string; name: string }[]>;
type DirectMessageCallback = (msg: Message, convId: string) => void;
type ReactionCallback = (data: {
  messageId: string;
  reactions: Record<string, number>;
  userReactions: Record<string, string>;
  reactionUsers: Record<string, string[]>;
}) => void;
type ReadReceiptCallback = (messageIds: string[], readerId: string) => void;
export interface PinnedRoomMessage {
  id: string;
  senderId?: string;
  senderName: string;
  content: string;
  pinnedBy?: string;
  pinnedAt?: number;
}
type PinnedMessageCallback = (pinnedMessage: PinnedRoomMessage | null) => void;

class RealtimeSocketManager {
  private socket: WebSocket | null = null;
  private reconnectTimer: any = null;
  private isConnecting = false;
  private currentRoomId: string | null = null;
  private currentUser: User | null = null;

  // Listeners
  private messageListeners: Map<string, Set<MessageCallback>> = new Map();
  private historyListeners: Map<string, Set<HistoryCallback>> = new Map();
  private presenceListeners: Map<string, Set<PresenceCallback>> = new Map();
  private globalPresenceListeners: Set<GlobalPresenceCallback> = new Set();
  private profileListeners: Map<string, Set<ProfileCallback>> = new Map();
  private adminEventListeners: Set<AdminEventCallback> = new Set();
  private friendReqListeners: Set<FriendReqCallback> = new Set();
  private userNotificationListeners: Set<(notification: any) => void> = new Set();
  private directMessageListeners: Map<string, Set<DirectMessageCallback>> = new Map();
  private globalDirectMessageListeners: Set<DirectMessageCallback> = new Set();
  private privateTypingListeners: Map<string, Set<PrivateTypingCallback>> = new Map();
  private privateAllTypingListeners: Set<(senderId: string, senderName: string, isTyping: boolean) => void> = new Set();
  private roomTypingListeners: Map<string, Set<RoomTypingCallback>> = new Map();
  private allRoomTypingListeners: Set<(typingByRoom: AllRoomsTypingMap) => void> = new Set();
  private latestRoomTyping: Map<string, Map<string, { id: string; name: string; updatedAt: number }>> = new Map();
  private reactionListeners: Map<string, Set<ReactionCallback>> = new Map();
  private roomReadListeners: Map<string, Set<ReadReceiptCallback>> = new Map();
  private directReadListeners: Map<string, Set<ReadReceiptCallback>> = new Map();
  private pinnedMessageListeners: Map<string, Set<PinnedMessageCallback>> = new Map();
  private roomBackgroundListeners: Map<string, Set<(backgroundTheme: string) => void>> = new Map();
  private allRoomBackgroundListeners: Set<(backgrounds: Record<string, string>) => void> = new Set();
  private latestRoomBackgrounds: Record<string, string> = {};
  private roomLockListeners: Map<string, Set<(isLocked: boolean) => void>> = new Map();
  private allRoomLockListeners: Set<(locks: Record<string, boolean>) => void> = new Set();
  private latestRoomLocks: Record<string, boolean> = {};
  private statusListeners: Set<(connected: boolean) => void> = new Set();
  private connectionStateListeners: Set<(state: 'connected' | 'reconnecting' | 'disconnected') => void> = new Set();
  private reconnectSuccessListeners: Set<() => void> = new Set();
  private cumulativeVisitorsListeners: Set<(count: number) => void> = new Set();
  private adminReportListeners: Set<(report: any) => void> = new Set();
  private callSignalListeners: Set<(signal: any) => void> = new Set();
  private consentSignalListeners: Set<(signal: { kind: 'request' | 'response' | 'cancel'; payload: any }) => void> = new Set();
  private luxuryGiftListeners: Map<string, Set<(giftData: any) => void>> = new Map();
  private roomPurgedListeners: Map<string, Set<() => void>> = new Map();
  private roomMessageDeletedListeners: Map<string, Set<(messageId: string) => void>> = new Map();
  private globalJoinListeners: Set<(user: { id: string; name: string; avatar?: string; role?: string; vipBadge?: string }) => void> = new Set();
  private globalLeaveListeners: Set<(user: { id: string; name: string; avatar?: string; role?: string; vipBadge?: string }) => void> = new Set();
  private roomUserJoinedListeners: Map<string, Set<(user: { id: string; name: string; avatar?: string; role?: string; vipBadge?: string }, eventId?: string) => void>> = new Map();
  private allRoomLastMessageListeners: Set<(lastMessages: Record<string, { senderName: string; content: string; type?: string; timestamp: number }>) => void> = new Set();
  private latestRoomLastMessages: Record<string, { senderName: string; content: string; type?: string; timestamp: number }> = {};
  private appUpdateNoticeListeners: Set<(notice: { version: string; message: string; pushedBy: string; timestamp: number }) => void> = new Set();
  private latestAppUpdateNotice: { version: string; message: string; pushedBy: string; timestamp: number } | null = null;
  private ticTacToeSignalListeners: Set<(signal: any) => void> = new Set();
  private ludoInviteListeners: Set<(invite: any) => void> = new Set();
  private ludoAcceptListeners: Set<(accept: any) => void> = new Set();
  private ludoSyncListeners: Map<string, Set<(data: { matchId: string; hostId?: string; event: any; patch?: any }) => void>> = new Map();
  private liveAudioStageListeners: Map<string, Set<(raisedHandUserIds: string[]) => void>> = new Map();
  private liveAudioSpeakersListeners: Map<string, Set<(speakers: any[]) => void>> = new Map();
  private liveAudioSpeakingListeners: Map<string, Set<(data: { userId: string; speaking: boolean }) => void>> = new Map();
  private liveAudioSignalListeners: Map<string, Set<(signal: any) => void>> = new Map();
  private roomClosedListeners: Set<(data: { roomId: string; closedBy?: string; reason?: string }) => void> = new Set();
  private forumUpdatedListeners: Set<(post: any) => void> = new Set();
  private storiesUpdatedListeners: Set<(story: any) => void> = new Set();
  private adminTickerListeners: Set<(ticker: any | null) => void> = new Set();
  private latestAdminTicker: any | null = null;
  private ownerBroadcastListeners: Set<(broadcast: any | null) => void> = new Set();
  private latestOwnerBroadcast: any | null = null;
  private promotionAnnouncedListeners: Set<(promotion: any) => void> = new Set();
  private globalGiftListeners: Set<(data: { gift: any; senderName: string; recipientName: string; roomId?: string | null; timestamp: number }) => void> = new Set();
  private chatGameListeners: Map<string, Set<(state: any) => void>> = new Map();
  private friendEventsListeners: Set<(event: { type: 'FRIENDS_LIST_UPDATED' | 'FRIEND_REMOVED' | 'FRIEND_REQUEST_RESOLVED' | 'FRIEND_ACCEPTED'; userId?: string; friendId?: string; friendName?: string; friendAvatar?: string; friends?: any[]; requestId?: string; status?: string }) => void> = new Set();
  private whatsappGroupListeners: Set<(data: { group: any; removedMemberId?: string }) => void> = new Set();
  private whatsappGroupMessageListeners: Map<string, Set<(message: any) => void>> = new Map();
  private ludoQueueListeners: Set<(entries: any[]) => void> = new Set();
  private latestLudoQueue: any[] = [];
  private ludoMatchedListeners: Set<(data: { matchId: string; hostId: string; opponentId: string; opponentName: string; opponentAvatar?: string; match?: any }) => void> = new Set();
  private notifiedLudoMatchIds: Set<string> = new Set();
  private ludoMatchUpdatedListeners: Map<string, Set<(match: any) => void>> = new Map();
  private isConnectedState = false;
  private connectionState: 'connected' | 'reconnecting' | 'disconnected' = 'disconnected';
  private reconnectAttempts = 0;
  private consecutiveFailures = 0;
  private wasDisconnected = false;
  private heartbeatTimer: any = null;
  private disconnectGraceTimer: any = null;
  private lastPongAt = Date.now();
  private tokenProvider: ((forceRefresh?: boolean) => Promise<string | null>) | null = null;
  private networkRecoveryHandler: (() => Promise<void>) | null = null;
  private visibilityBound = false;
  private latestCumulativeVisitorsCount = 0;
  private latestGlobalUsers: User[] = [];
  private latestRoomPresence: Map<string, { count: number; users: User[] }> = new Map();
  private pendingQueue: Array<{ type: string; payload: any }> = [];

  setTokenProvider(provider: (forceRefresh?: boolean) => Promise<string | null>) {
    this.tokenProvider = provider;
  }

  setNetworkRecoveryHandler(handler: () => Promise<void>) {
    this.networkRecoveryHandler = handler;
  }

  async getValidToken(forceRefresh: boolean = false): Promise<string | null> {
    if (!this.tokenProvider) return null;
    try {
      return await Promise.race([
        this.tokenProvider(forceRefresh),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
      ]);
    } catch {
      return null;
    }
  }

  async refreshTokenIfNeeded(forceRefresh: boolean = true): Promise<string | null> {
    const token = await this.getValidToken(forceRefresh);
    if (token && this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.send('TOKEN_REFRESH', { token, userId: this.currentUser?.id });
    }
    return token;
  }

  async apiFetchWithRefresh(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    const buildHeaders = (token: string | null) => {
      const headers = new Headers(init.headers || {});
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return headers;
    };

    const initialToken = await this.getValidToken(false);
    let response = await fetch(input, { ...init, headers: buildHeaders(initialToken) });
    if (response.status === 401) {
      const freshToken = await this.getValidToken(true);
      if (freshToken) {
        const retryHeaders = new Headers(init.headers || {});
        retryHeaders.set('Authorization', `Bearer ${freshToken}`);
        response = await fetch(input, { ...init, headers: retryHeaders });
      }
    }
    return response;
  }

  isConnected(): boolean {
    return this.isConnectedState && this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  getConnectionState(): 'connected' | 'reconnecting' | 'disconnected' {
    return this.connectionState;
  }

  subscribeToConnectionState(
    callback: (state: 'connected' | 'reconnecting' | 'disconnected') => void
  ): () => void {
    callback(this.connectionState);
    this.connectionStateListeners.add(callback);
    return () => {
      this.connectionStateListeners.delete(callback);
    };
  }

  subscribeToConnectionStatus(callback: (connected: boolean) => void): () => void {
    callback(this.isConnected());
    this.statusListeners.add(callback);
    return () => {
      this.statusListeners.delete(callback);
    };
  }

  subscribeToReconnectSuccess(callback: () => void): () => void {
    this.reconnectSuccessListeners.add(callback);
    return () => {
      this.reconnectSuccessListeners.delete(callback);
    };
  }

  private notifyStatusListeners(status: boolean) {
    const nextState: 'connected' | 'reconnecting' | 'disconnected' = status
      ? 'connected'
      : this.reconnectAttempts > 0
      ? 'reconnecting'
      : 'disconnected';
    if (this.connectionState === nextState && status === this.isConnectedState) {
      return;
    }
    this.connectionState = nextState;
    this.connectionStateListeners.forEach((cb) => {
      try {
        cb(this.connectionState);
      } catch {}
    });
    this.statusListeners.forEach((cb) => {
      try {
        cb(status);
      } catch (err) {
        console.warn('[RealtimeSocket] Status listener error:', err);
      }
    });
  }

  private scheduleDisconnectedStatus() {
    clearTimeout(this.disconnectGraceTimer);
    if (this.consecutiveFailures >= 3) {
      this.notifyStatusListeners(false);
      return;
    }
    // Brief grace window so silent 1-2s proxy/network blips recover without flashing "disconnected"
    this.disconnectGraceTimer = setTimeout(() => {
      if (!this.isConnectedState) {
        this.notifyStatusListeners(false);
      }
    }, 4500);
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.lastPongAt = Date.now();
    this.heartbeatTimer = setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        // Detect silently stalled half-open sockets (>42s without any incoming message/pong)
        if (Date.now() - this.lastPongAt > 42000) {
          try {
            this.socket.close();
          } catch {}
          return;
        }
        this.send('HEARTBEAT', { userId: this.currentUser?.id, timestamp: Date.now() });
        this.send('PING', { timestamp: Date.now() });
      }
    }, 14000);
  }

  private stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private bindVisibilityReconnect() {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.stopHeartbeat();
      } else if (document.visibilityState === 'visible') {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
          this.startHeartbeat();
          this.send('HEARTBEAT', { userId: this.currentUser?.id, timestamp: Date.now() });
        } else if (this.currentUser) {
          this.connect(this.currentUser);
        }
      }
    });
    window.addEventListener('online', () => {
      if (this.currentUser && (!this.socket || this.socket.readyState !== WebSocket.OPEN)) {
        this.connect(this.currentUser);
      }
    });
  }

  async connect(user?: User) {
    const prevUser = this.currentUser;
    if (user) this.currentUser = user;
    if (typeof window === 'undefined') return;
    this.bindVisibilityReconnect();

    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      if (
        user &&
        (!prevUser ||
          prevUser.id !== user.id ||
          prevUser.name !== user.name ||
          prevUser.avatar !== user.avatar ||
          prevUser.isGuest !== user.isGuest ||
          prevUser.sessionId !== user.sessionId)
      ) {
        this.getValidToken(false).then((token) => {
          if ((token || user.isGuest) && this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.send('USER_REGISTER', { user, token: token || undefined });
          } else if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.close(4001, 'Firebase authentication required');
          }
        });
      }
      return;
    }
    if (this.socket && this.socket.readyState === WebSocket.CONNECTING) {
      return;
    }
    if (this.isConnecting) return;

    this.isConnecting = true;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const wsUrl = `${protocol}//${host}/ws`;

    console.log('[RealtimeSocket] Connecting to', wsUrl);

    try {
      const socket = new WebSocket(wsUrl);
      this.socket = socket;

      socket.onopen = async () => {
        const authToken = await this.getValidToken(false);
        if (this.socket !== socket || socket.readyState !== WebSocket.OPEN) return;
        if (!authToken && !this.currentUser?.isGuest) {
          console.warn('[RealtimeSocket] Firebase authentication is required; closing unauthenticated socket.');
          socket.close(4001, 'Firebase authentication required');
          return;
        }

        console.log('[RealtimeSocket] Connected to real-time server 🚀');
        clearTimeout(this.disconnectGraceTimer);
        clearTimeout(this.reconnectTimer);
        const reconnected = this.wasDisconnected;
        this.isConnecting = false;
        this.isConnectedState = true;
        this.lastPongAt = Date.now();
        this.reconnectAttempts = 0;
        this.consecutiveFailures = 0;
        this.wasDisconnected = false;
        this.notifyStatusListeners(true);
        this.startHeartbeat();

        if (this.currentUser) {
          socket.send(JSON.stringify({ type: 'USER_REGISTER', payload: { user: this.currentUser, token: authToken } }));
        }

        if (this.currentRoomId && this.currentUser) {
          this.pendingQueue = this.pendingQueue.filter((item) => item.type !== 'JOIN_ROOM');
          socket.send(JSON.stringify({ type: 'JOIN_ROOM', payload: { roomId: this.currentRoomId, user: this.currentUser } }));
        }

        // Keep unsent events queued if the transport closes while flushing.
        while (this.pendingQueue.length > 0 && this.socket === socket && socket.readyState === WebSocket.OPEN) {
          const next = this.pendingQueue[0];
          try {
            socket.send(JSON.stringify(next));
            this.pendingQueue.shift();
          } catch (error) {
            console.warn('[RealtimeSocket] Queued event flush paused; will retry after reconnect.', error);
            socket.close();
            break;
          }
        }

        if (reconnected) {
          this.reconnectSuccessListeners.forEach((cb) => {
            try { cb(); } catch {}
          });
        }
      };

      socket.onmessage = (event) => {
        if (this.socket !== socket) return;
        this.lastPongAt = Date.now();
        try {
          this.handleIncoming(JSON.parse(event.data));
        } catch (e) {
          console.warn('[RealtimeSocket] Parse error:', e);
        }
      };

      socket.onclose = () => {
        // Ignore events from an obsolete socket; they must not tear down a newer connection.
        if (this.socket !== socket) return;
        this.socket = null;
        this.isConnecting = false;
        this.isConnectedState = false;
        this.wasDisconnected = true;
        this.stopHeartbeat();
        this.reconnectAttempts += 1;
        this.consecutiveFailures += 1;
        this.scheduleDisconnectedStatus();

        if (this.consecutiveFailures >= 2 && this.networkRecoveryHandler) {
          this.networkRecoveryHandler().catch(() => {});
        }

        const exponentialDelay = Math.min(15000, 750 * Math.pow(2, Math.min(this.consecutiveFailures - 1, 4)));
        const retryMs = exponentialDelay + Math.floor(Math.random() * 400);
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => this.connect(), retryMs);
      };

      socket.onerror = (err) => {
        if (this.socket !== socket) return;
        console.warn('[RealtimeSocket] Socket notice:', err);
        this.isConnectedState = false;
        this.scheduleDisconnectedStatus();
      };
    } catch (e) {
      console.warn('[RealtimeSocket] Failed to create socket:', e);
      this.isConnecting = false;
      this.isConnectedState = false;
      this.wasDisconnected = true;
      this.consecutiveFailures += 1;
      this.scheduleDisconnectedStatus();
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => {
        this.connect();
      }, 1500);
    }
  }

  private send(type: string, payload: any) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify({ type, payload }));
        return;
      } catch (error) {
        console.warn('[RealtimeSocket] Send failed; preserving event for reconnect.', error);
        try { this.socket.close(); } catch {}
      }
    }
    {
      const queueableTypes = new Set([
        'JOIN_ROOM',
        'LEAVE_ROOM',
        'SEND_MESSAGE',
        'DIRECT_MESSAGE',
        'USER_NOTIFICATION',
        'FRIEND_REQUEST',
        'ACCEPT_FRIEND',
        'REMOVE_FRIEND',
        'DIRECT_MESSAGE_READ',
        'ROOM_MESSAGES_READ',
        'MESSAGE_REACTION',
        'UPDATE_PROFILE',
        'DELETE_ROOM_MESSAGE',
        'CLEAR_ROOM_MESSAGES',
        'SET_PINNED_MESSAGE',
        'ADMIN_ACTION',
        'ADMIN_TICKER_UPDATE',
        'OWNER_BROADCAST_UPDATE',
        'PROMOTION_ANNOUNCED'
      ]);
      if (queueableTypes.has(type)) {
        if (type === 'JOIN_ROOM' || type === 'LEAVE_ROOM' || type === 'UPDATE_PROFILE') {
          this.pendingQueue = this.pendingQueue.filter((item) => item.type !== type);
        }
        if (this.pendingQueue.length >= 50) {
          this.pendingQueue.shift();
        }
        this.pendingQueue.push({ type, payload });
      }
      // Auto connect if not connected
      this.connect();
    }
  }

  private handleIncoming(action: { type: string; [key: string]: any }) {
    const { type } = action;

    switch (type) {
      case 'PONG':
      case 'HEARTBEAT_ACK':
      case 'TOKEN_REFRESH_ACK': {
        this.consecutiveFailures = 0;
        break;
      }

      case 'AUTH_EXPIRED': {
        this.refreshTokenIfNeeded(true).catch(() => {});
        break;
      }
      case 'ROOM_HISTORY': {
        const { roomId, messages } = action;
        const listeners = this.historyListeners.get(roomId);
        if (listeners) {
          listeners.forEach(cb => cb(messages));
        }
        break;
      }

      case 'NEW_MESSAGE': {
        const { roomId, message } = action;
        // Derive the room-card preview from the primary message event itself.
        // This avoids waiting for a separate summary broadcast and keeps every
        // connected lobby in sync as soon as the message arrives.
        if (
          roomId &&
          message &&
          !message.isPrivate &&
          message.type !== 'private' &&
          message.type !== 'system_welcome' &&
          message.type !== 'join'
        ) {
          const previewContent =
            message.type === 'gift' && message.gift?.name
              ? `🎁 أرسل ${message.gift.name}`
              : message.type === 'voice'
              ? '🎤 رسالة صوتية'
              : message.type === 'image'
              ? '📷 صورة'
              : message.type === 'video'
              ? '🎬 فيديو'
              : message.type === 'sticker'
              ? `${message.stickerEmoji || ''} ${message.stickerLabel || 'ملصق'}`.trim()
              : String(message.content || message.text || '');
          if (previewContent) {
            const nextSummary = {
              senderName: message.senderName || 'عضو',
              content: previewContent.slice(0, 120),
              type: message.type,
              timestamp: Number(message.timestamp) || Date.now()
            };
            const previous = this.latestRoomLastMessages[roomId];
            if (!previous || nextSummary.timestamp >= previous.timestamp) {
              this.latestRoomLastMessages = {
                ...this.latestRoomLastMessages,
                [roomId]: nextSummary
              };
              this.allRoomLastMessageListeners.forEach(cb => cb({ ...this.latestRoomLastMessages }));
            }
          }
        }
        const listeners = this.messageListeners.get(roomId);
        if (listeners) {
          listeners.forEach(cb => cb(message));
        }
        break;
      }

      case 'PRESENCE_UPDATE': {
        const { roomId, count, users } = action;
        const normalizedUsers = Array.isArray(users) ? users : [];
        const normalizedCount = Math.max(1, Number(count) || normalizedUsers.length);
        if (roomId) {
          this.latestRoomPresence.set(roomId, { count: normalizedCount, users: normalizedUsers });
        }
        const listeners = this.presenceListeners.get(roomId);
        if (listeners) {
          listeners.forEach(cb => cb(normalizedCount, normalizedUsers));
        }
        break;
      }

      case 'GLOBAL_PRESENCE_UPDATE': {
        const { users } = action;
        if (Array.isArray(users)) {
          this.latestGlobalUsers = users;
          this.globalPresenceListeners.forEach(cb => cb(users));
        }
        break;
      }

      case 'USER_PROFILE_UPDATED': {
        const { userId, user } = action;
        const listeners = this.profileListeners.get(userId);
        if (listeners) {
          listeners.forEach(cb => cb(user));
        }
        break;
      }

      case 'AVATAR_CHANGED': {
        const { userId, avatar } = action;
        const listeners = this.profileListeners.get(userId);
        if (listeners) {
          listeners.forEach(cb => cb({ avatar }));
        }
        break;
      }

      case 'ADMIN_EVENT': {
        const { targetUserId, updates } = action;
        this.adminEventListeners.forEach(cb => cb(targetUserId, updates));
        // Also fire profile listener for target user
        const profListeners = this.profileListeners.get(targetUserId);
        if (profListeners) {
          profListeners.forEach(cb => cb(updates));
        }
        break;
      }

      case 'NEW_DIRECT_MESSAGE': {
        const { convId, message } = action;
        if (convId && message) {
          const listeners = this.directMessageListeners.get(convId);
          if (listeners) {
            listeners.forEach(cb => cb(message, convId));
          }
          this.globalDirectMessageListeners.forEach(cb => cb(message, convId));
        }
        break;
      }

      case 'DIRECT_CHATS_UPDATED': {
        const { convId, message } = action;
        if (convId && message) {
          this.globalDirectMessageListeners.forEach(cb => cb(message, convId));
        }
        break;
      }

      case 'NEW_FRIEND_REQUEST': {
        const { request } = action;
        if (request) {
          this.friendReqListeners.forEach(cb => cb(request));
        }
        break;
      }

      case 'FRIENDS_LIST_UPDATED':
      case 'FRIEND_REMOVED':
      case 'FRIEND_REQUEST_RESOLVED':
      case 'FRIEND_ACCEPTED': {
        this.friendEventsListeners.forEach((cb) => {
          try {
            cb({
              type: type as 'FRIENDS_LIST_UPDATED' | 'FRIEND_REMOVED' | 'FRIEND_REQUEST_RESOLVED' | 'FRIEND_ACCEPTED',
              userId: action.userId,
              friendId: action.friendId || action.removedFriendId,
              friendName: action.friendName,
              friendAvatar: action.friendAvatar,
              friends: Array.isArray(action.friends) ? action.friends : undefined,
              requestId: action.requestId,
              status: action.status,
            });
          } catch {}
        });
        break;
      }

      case 'WHATSAPP_GROUPS_UPDATED': {
        if (action.group) {
          this.whatsappGroupListeners.forEach((cb) => {
            try {
              cb({ group: action.group, removedMemberId: action.removedMemberId });
            } catch {}
          });
        }
        break;
      }

      case 'WHATSAPP_GROUP_MESSAGE': {
        if (action.groupId && action.message) {
          this.whatsappGroupMessageListeners.get(action.groupId)?.forEach((cb) => {
            try {
              cb(action.message);
            } catch {}
          });
        }
        break;
      }

      case 'LUDO_QUEUE_UPDATED': {
        const entries = Array.isArray(action.entries) ? action.entries : [];
        this.latestLudoQueue = entries;
        this.ludoQueueListeners.forEach((cb) => {
          try {
            cb(entries);
          } catch {}
        });
        break;
      }

      case 'LUDO_MATCHED': {
        if (action.matchId && action.hostId) {
          const matchId = String(action.matchId);
          if (
            typeof window !== 'undefined' &&
            typeof document !== 'undefined' &&
            document.hidden &&
            'Notification' in window &&
            Notification.permission === 'granted' &&
            !this.notifiedLudoMatchIds.has(matchId)
          ) {
            this.notifiedLudoMatchIds.add(matchId);
            if (this.notifiedLudoMatchIds.size > 300) {
              const first = this.notifiedLudoMatchIds.values().next().value;
              if (first) this.notifiedLudoMatchIds.delete(first);
            }
            const title = 'تم العثور على لاعب للودو 🎲';
            const body = `تمت مطابقتك مع ${String(action.opponentName || 'لاعب')}، جاري تجهيز المباراة`;
            const options: NotificationOptions = {
              body,
              icon: '/pwa-192x192.png',
              badge: '/pwa-192x192.png',
              tag: `ludo-match-${matchId}`,
              data: { kind: 'ludo_match', ludoMatchId: matchId },
              dir: 'rtl',
              lang: 'ar',
            };
            if ('serviceWorker' in navigator) {
              navigator.serviceWorker.ready
                .then((registration) => registration.showNotification(title, options))
                .catch(() => {
                  try { new Notification(title, options); } catch {}
                });
            } else {
              try { new Notification(title, options); } catch {}
            }
          }
          this.ludoMatchedListeners.forEach((cb) => {
            try {
              cb({
                matchId: String(action.matchId),
                hostId: String(action.hostId),
                opponentId: String(action.opponentId || ''),
                opponentName: String(action.opponentName || ''),
                opponentAvatar: action.opponentAvatar,
                match: action.match,
              });
            } catch {}
          });
        }
        break;
      }

      case 'LUDO_MATCH_UPDATED': {
        if (action.matchId && action.match) {
          this.ludoMatchUpdatedListeners.get(String(action.matchId))?.forEach((cb) => {
            try {
              cb(action.match);
            } catch {}
          });
        }
        break;
      }

      case 'NEW_USER_NOTIFICATION': {
        const { notification } = action;
        if (notification) {
          this.userNotificationListeners.forEach(cb => cb(notification));
        }
        break;
      }

      case 'PRIVATE_TYPING_UPDATE': {
        const { senderId, senderName, targetUserId, isTyping } = action;
        if (
          targetUserId &&
          this.currentUser &&
          targetUserId !== this.currentUser.id &&
          targetUserId !== this.currentUser.sessionId
        ) {
          break;
        }
        const listeners = this.privateTypingListeners.get(senderId);
        if (listeners) {
          listeners.forEach(cb => cb(!!isTyping, senderName || ''));
        }
        if (senderId) {
          this.privateAllTypingListeners.forEach(cb => cb(senderId, senderName || '', !!isTyping));
        }
        break;
      }

      case 'ALL_ROOM_TYPING': {
        const rawMap =
          action.typingByRoom && typeof action.typingByRoom === 'object'
            ? (action.typingByRoom as Record<string, { userId?: string; id?: string; userName?: string; name?: string }[]>)
            : {};
        this.latestRoomTyping.clear();
        const now = Date.now();
        Object.entries(rawMap).forEach(([rId, list]) => {
          if (!Array.isArray(list) || list.length === 0) return;
          const roomMap = new Map<string, { id: string; name: string; updatedAt: number }>();
          list.forEach((u) => {
            const uid = u?.userId || u?.id;
            const uName = u?.userName || u?.name || 'عضو شات مصر';
            if (uid) {
              roomMap.set(uid, { id: uid, name: uName, updatedAt: now });
            }
          });
          if (roomMap.size > 0) {
            this.latestRoomTyping.set(rId, roomMap);
          }
        });
        this.emitAllRoomsTyping();
        break;
      }

      case 'ROOM_TYPING_UPDATE': {
        const { roomId, userId, userName, isTyping } = action;
        if (roomId && userId) {
          this.updateRoomTypingCache(roomId, userId, userName || 'عضو شات مصر', !!isTyping);
          const listeners = this.roomTypingListeners.get(roomId);
          if (listeners) {
            listeners.forEach(cb => cb(userId, userName || '', !!isTyping));
          }
          this.emitAllRoomsTyping();
        }
        break;
      }

      case 'MESSAGE_REACTION_UPDATED': {
        const { roomId, messageId, reactions, userReactions, reactionUsers } = action;
        const listeners = this.reactionListeners.get(roomId);
        if (listeners) {
          listeners.forEach(cb =>
            cb({
              messageId,
              reactions: reactions || {},
              userReactions: userReactions || {},
              reactionUsers: reactionUsers || {}
            })
          );
        }
        break;
      }

      case 'ROOM_MESSAGES_READ_UPDATE': {
        const { roomId, readerId, messageIds } = action;
        const listeners = this.roomReadListeners.get(roomId);
        if (listeners && Array.isArray(messageIds)) {
          listeners.forEach(cb => cb(messageIds, readerId || ''));
        }
        break;
      }

      case 'DIRECT_MESSAGE_READ_UPDATE': {
        const { convId, readerId, messageIds } = action;
        const listeners = this.directReadListeners.get(convId);
        if (listeners && Array.isArray(messageIds)) {
          listeners.forEach(cb => cb(messageIds, readerId || ''));
        }
        break;
      }

      case 'ROOM_PINNED_MESSAGE': {
        const { roomId, pinnedMessage } = action;
        if (roomId) {
          const listeners = this.pinnedMessageListeners.get(roomId);
          if (listeners) {
            listeners.forEach(cb => cb(pinnedMessage || null));
          }
        }
        break;
      }

      case 'ALL_ROOM_BACKGROUNDS': {
        const backgrounds = (action.backgrounds && typeof action.backgrounds === 'object')
          ? (action.backgrounds as Record<string, string>)
          : {};
        this.latestRoomBackgrounds = { ...backgrounds };
        this.allRoomBackgroundListeners.forEach(cb => cb(this.latestRoomBackgrounds));
        Object.entries(backgrounds).forEach(([rId, theme]) => {
          const listeners = this.roomBackgroundListeners.get(rId);
          if (listeners) {
            listeners.forEach(cb => cb(theme || 'default'));
          }
        });
        break;
      }

      case 'ROOM_BACKGROUND_UPDATED': {
        const { roomId, backgroundTheme } = action;
        if (roomId) {
          const normalized = typeof backgroundTheme === 'string' && backgroundTheme ? backgroundTheme : 'default';
          if (normalized === 'default') {
            delete this.latestRoomBackgrounds[roomId];
          } else {
            this.latestRoomBackgrounds[roomId] = normalized;
          }
          this.allRoomBackgroundListeners.forEach(cb => cb({ ...this.latestRoomBackgrounds }));
          const listeners = this.roomBackgroundListeners.get(roomId);
          if (listeners) {
            listeners.forEach(cb => cb(normalized));
          }
        }
        break;
      }

      case 'ALL_ROOM_LOCKS': {
        const locks = (action.locks && typeof action.locks === 'object')
          ? (action.locks as Record<string, boolean>)
          : {};
        this.latestRoomLocks = { ...locks };
        this.allRoomLockListeners.forEach(cb => cb(this.latestRoomLocks));
        Object.entries(locks).forEach(([rId, locked]) => {
          const listeners = this.roomLockListeners.get(rId);
          if (listeners) {
            listeners.forEach(cb => cb(Boolean(locked)));
          }
        });
        break;
      }

      case 'ROOM_LOCK_UPDATED': {
        const { roomId, isLocked } = action;
        if (roomId) {
          const nextLocked = Boolean(isLocked);
          if (nextLocked) {
            this.latestRoomLocks[roomId] = true;
          } else {
            delete this.latestRoomLocks[roomId];
          }
          this.allRoomLockListeners.forEach(cb => cb({ ...this.latestRoomLocks }));
          const listeners = this.roomLockListeners.get(roomId);
          if (listeners) {
            listeners.forEach(cb => cb(nextLocked));
          }
        }
        break;
      }

      case 'CUMULATIVE_VISITORS_UPDATE': {
        const count = Number(action.count);
        if (!isNaN(count) && count >= 0) {
          this.latestCumulativeVisitorsCount = Math.max(this.latestCumulativeVisitorsCount, count);
          this.cumulativeVisitorsListeners.forEach(cb => cb(this.latestCumulativeVisitorsCount));
        }
        break;
      }

      case 'ADMIN_REPORT_RECEIVED': {
        if (action.report) {
          this.adminReportListeners.forEach(cb => cb(action.report));
        }
        break;
      }

      case 'CALL_SIGNAL': {
        if (action.signal) {
          this.callSignalListeners.forEach(cb => cb(action.signal));
        }
        break;
      }

      case 'CONSENT_SIGNAL': {
        if (action.kind && action.payload) {
          this.consentSignalListeners.forEach(cb => cb({ kind: action.kind, payload: action.payload }));
        }
        break;
      }

      case 'LUXURY_GIFT_BROADCAST': {
        if (action.roomId && action.giftData) {
          this.luxuryGiftListeners.get(action.roomId)?.forEach(cb => cb(action.giftData));
        }
        break;
      }

      case 'ROOM_PURGED': {
        if (action.roomId) {
          this.roomPurgedListeners.get(action.roomId)?.forEach(cb => cb());
        }
        break;
      }

      case 'ROOM_MESSAGE_DELETED': {
        if (action.roomId && action.messageId) {
          this.roomMessageDeletedListeners.get(action.roomId)?.forEach(cb => cb(action.messageId));
        }
        break;
      }

      case 'GLOBAL_USER_JOINED': {
        if (action.user && action.user.name) {
          this.globalJoinListeners.forEach(cb => cb(action.user));
        }
        break;
      }

      case 'GLOBAL_USER_LEFT': {
        if (action.user && action.user.id) {
          this.globalLeaveListeners.forEach((cb) => {
            try { cb(action.user); } catch {}
          });
        }
        break;
      }

      case 'ROOM_USER_JOINED': {
        const { roomId, user, eventId } = action;
        if (roomId && user && user.id && user.name) {
          this.roomUserJoinedListeners.get(roomId)?.forEach(cb => cb(user, eventId));
        }
        break;
      }

      case 'ALL_ROOM_LAST_MESSAGES': {
        const lastMessages = (action.lastMessages && typeof action.lastMessages === 'object')
          ? (action.lastMessages as Record<string, { senderName: string; content: string; type?: string; timestamp: number }>)
          : {};
        this.latestRoomLastMessages = { ...lastMessages };
        this.allRoomLastMessageListeners.forEach(cb => cb({ ...this.latestRoomLastMessages }));
        break;
      }

      case 'ROOM_LAST_MESSAGE_UPDATED': {
        if (action.roomId && action.lastMessage) {
          this.latestRoomLastMessages = {
            ...this.latestRoomLastMessages,
            [action.roomId]: action.lastMessage
          };
          this.allRoomLastMessageListeners.forEach(cb => cb({ ...this.latestRoomLastMessages }));
        }
        break;
      }

      case 'APP_UPDATE_NOTICE': {
        if (action.notice) {
          this.latestAppUpdateNotice = action.notice;
          this.appUpdateNoticeListeners.forEach(cb => cb(action.notice));
        }
        break;
      }

      case 'TICTACTOE_SIGNAL': {
        if (action.signal) {
          this.ticTacToeSignalListeners.forEach(cb => cb(action.signal));
        }
        break;
      }

      case 'LUDO_INVITE': {
        if (action.invite) {
          this.ludoInviteListeners.forEach(cb => cb(action.invite));
        }
        break;
      }

      case 'LUDO_ACCEPT': {
        if (action.accept) {
          this.ludoAcceptListeners.forEach(cb => cb(action.accept));
        }
        break;
      }

      case 'LUDO_SYNC': {
        if (action.matchId && action.event) {
          const payloadData = {
            matchId: String(action.matchId),
            hostId: action.hostId ? String(action.hostId) : undefined,
            event: action.event,
            patch: action.patch || null
          };
          this.ludoSyncListeners.get(payloadData.matchId)?.forEach(cb => cb(payloadData));
        }
        break;
      }

      case 'LIVE_AUDIO_STAGE_UPDATE': {
        if (action.roomId && Array.isArray(action.raisedHandUserIds)) {
          this.liveAudioStageListeners.get(action.roomId)?.forEach((cb) => cb(action.raisedHandUserIds));
        }
        break;
      }

      case 'LIVE_AUDIO_SPEAKERS_UPDATE': {
        if (action.roomId && Array.isArray(action.speakers)) {
          this.liveAudioSpeakersListeners.get(action.roomId)?.forEach((cb) => cb(action.speakers));
        }
        break;
      }

      case 'LIVE_AUDIO_SPEAKING': {
        if (action.roomId && action.userId) {
          this.liveAudioSpeakingListeners.get(action.roomId)?.forEach((cb) =>
            cb({ userId: action.userId, speaking: Boolean(action.speaking) })
          );
        }
        break;
      }

      case 'LIVE_AUDIO_SIGNAL': {
        if (action.roomId && action.signal) {
          this.liveAudioSignalListeners.get(action.roomId)?.forEach((cb) => cb(action.signal));
        }
        break;
      }

      case 'ROOM_CLOSED': {
        if (action.roomId) {
          this.roomClosedListeners.forEach((cb) => cb({ roomId: action.roomId, closedBy: action.closedBy, reason: action.reason }));
        }
        break;
      }

      case 'FORUM_UPDATED': {
        if (action.post) {
          this.forumUpdatedListeners.forEach(cb => cb(action.post));
        }
        break;
      }

      case 'STORIES_UPDATED': {
        if (action.story) {
          this.storiesUpdatedListeners.forEach(cb => cb(action.story));
        }
        break;
      }

      case 'ADMIN_TICKER_UPDATED': {
        this.latestAdminTicker = action.ticker || null;
        this.adminTickerListeners.forEach((cb) => cb(this.latestAdminTicker));
        break;
      }

      case 'OWNER_BROADCAST_UPDATED': {
        this.latestOwnerBroadcast = action.broadcast || null;
        this.ownerBroadcastListeners.forEach((cb) => cb(this.latestOwnerBroadcast));
        break;
      }

      case 'PROMOTION_ANNOUNCED': {
        if (action.promotion) {
          this.promotionAnnouncedListeners.forEach((cb) => cb(action.promotion));
        }
        break;
      }

      case 'GLOBAL_GIFT_BROADCAST': {
        if (action.gift && action.senderName && action.recipientName) {
          this.globalGiftListeners.forEach((cb) =>
            cb({
              gift: action.gift,
              senderName: action.senderName,
              recipientName: action.recipientName,
              roomId: action.roomId || null,
              timestamp: action.timestamp || Date.now(),
            })
          );
        }
        break;
      }

      case 'CHAT_GAME_UPDATED': {
        if (action.scopeId && action.state) {
          this.chatGameListeners.get(action.scopeId)?.forEach((cb) => cb(action.state));
        }
        break;
      }

      default:
        break;
    }
  }

  // API Methods
  registerUser(user: User) {
    this.currentUser = user;
    this.getValidToken(false).then((token) => {
      if ((token || user.isGuest) && this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.send('USER_REGISTER', { user, token: token || undefined });
      } else if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.socket.close(4001, 'Firebase authentication required');
      }
    });
  }

  joinRoom(roomId: string, user: User, isPrivate: boolean = false) {
    this.currentRoomId = roomId;
    this.currentUser = user;
    this.send('JOIN_ROOM', { roomId, user, isPrivate });
  }

  leaveRoom(roomId: string, userId: string) {
    if (this.currentRoomId === roomId) {
      this.currentRoomId = null;
    }
    this.send('LEAVE_ROOM', { roomId, userId });
  }

  sendMessage(roomId: string, message: Partial<Message>) {
    this.send('SEND_MESSAGE', { roomId, message });
  }

  updateProfile(user: Partial<User> & { id: string }) {
    this.send('UPDATE_PROFILE', { user });
  }

  updateAvatar(userId: string, avatar: string) {
    this.send('UPDATE_AVATAR', { userId, avatar });
  }

  sendAdminAction(targetUserId: string, updates: Partial<User>) {
    this.send('ADMIN_ACTION', { targetUserId, updates });
  }

  sendDirectMessage(convId: string, recipientId: string, message: Partial<Message>, recipientSessionId?: string) {
    this.send('DIRECT_MESSAGE', { convId, recipientId, recipientSessionId, message });
  }

  sendUserNotification(notification: any) {
    if (!notification?.targetUserId) return;
    this.send('USER_NOTIFICATION', { notification });
  }

  sendMessageReaction(
    roomId: string,
    messageId: string,
    reactions: Record<string, number>,
    userReactions: Record<string, string>,
    reactionUsers: Record<string, string[]>
  ) {
    this.send('MESSAGE_REACTION', { roomId, messageId, reactions, userReactions, reactionUsers });
  }

  sendRoomMessagesRead(roomId: string, readerId: string, messageIds: string[]) {
    if (!messageIds.length) return;
    this.send('ROOM_MESSAGES_READ', { roomId, readerId, messageIds });
  }

  sendDirectMessagesRead(convId: string, readerId: string, senderId: string, messageIds: string[]) {
    if (!messageIds.length) return;
    this.send('DIRECT_MESSAGE_READ', { convId, readerId, senderId, messageIds });
  }

  sendRoomTyping(roomId: string, userId: string, userName: string, isTyping: boolean) {
    this.send('ROOM_TYPING', { roomId, userId, userName, isTyping });
  }

  setRoomPinnedMessage(roomId: string, pinnedMessage: PinnedRoomMessage | null) {
    this.send('SET_PINNED_MESSAGE', { roomId, pinnedMessage });
  }

  updateRoomBackground(roomId: string, backgroundTheme: string) {
    const normalized = backgroundTheme && backgroundTheme !== 'default' ? backgroundTheme : 'default';
    if (normalized === 'default') {
      delete this.latestRoomBackgrounds[roomId];
    } else {
      this.latestRoomBackgrounds[roomId] = normalized;
    }
    this.send('UPDATE_ROOM_BACKGROUND', { roomId, backgroundTheme: normalized });
  }

  updateRoomLock(roomId: string, isLocked: boolean) {
    const nextLocked = Boolean(isLocked);
    if (nextLocked) {
      this.latestRoomLocks[roomId] = true;
    } else {
      delete this.latestRoomLocks[roomId];
    }
    this.send('UPDATE_ROOM_LOCK', { roomId, isLocked: nextLocked });
  }

  creditInstaPayCoins(userId: string, coinsToAdd: number, order: any) {
    this.send('INSTAPAY_CREDIT_COINS', { userId, coinsToAdd, order });
  }

  creditPaymobCoins(userId: string, coinsToAdd: number, order: any) {
    this.creditInstaPayCoins(userId, coinsToAdd, order);
  }

  sendFriendRequest(request: FriendRequest) {
    this.send('FRIEND_REQUEST', { request });
  }

  sendDeclineFriend(requestId: string, userId: string, friendId: string) {
    this.send('DECLINE_FRIEND', { requestId, userId, friendId });
  }

  sendAcceptFriend(
    requestId: string,
    userId: string,
    friendId: string,
    friendData?: any,
    currentUserData?: any
  ) {
    this.send('ACCEPT_FRIEND', { requestId, userId, friendId, friendData, currentUserData });
  }

  sendRemoveFriend(userId: string, friendId: string) {
    this.send('REMOVE_FRIEND', { userId, friendId });
  }

  sendUserReport(report: {
    reporterId: string;
    reporterName: string;
    reportedUserId: string;
    reportedUserName: string;
    reason: string;
    details?: string;
    timestamp: number;
  }) {
    this.send('USER_REPORT', { report });
  }

  registerVisit(visitToken: string, clientHighestCount?: number) {
    this.send('REGISTER_VISIT', { visitToken, clientHighestCount });
  }

  syncCumulativeVisitorsCount(count: number) {
    if (!isNaN(count) && count > this.latestCumulativeVisitorsCount) {
      this.latestCumulativeVisitorsCount = count;
    }
    this.send('SYNC_VISITORS_COUNT', { count });
  }

  subscribeToCumulativeVisitors(callback: (count: number) => void): () => void {
    this.cumulativeVisitorsListeners.add(callback);
    if (this.latestCumulativeVisitorsCount > 0) {
      callback(this.latestCumulativeVisitorsCount);
    }
    return () => {
      this.cumulativeVisitorsListeners.delete(callback);
    };
  }

  subscribeToAdminReports(callback: (report: any) => void): () => void {
    this.adminReportListeners.add(callback);
    return () => {
      this.adminReportListeners.delete(callback);
    };
  }

  sendCallSignal(targetUserId: string, signal: any) {
    this.send('CALL_SIGNAL', { targetUserId, signal });
  }

  subscribeToCallSignals(callback: (signal: any) => void): () => void {
    this.callSignalListeners.add(callback);
    return () => {
      this.callSignalListeners.delete(callback);
    };
  }

  sendClearRoomMessages(roomId: string) {
    this.send('CLEAR_ROOM_MESSAGES', { roomId });
  }

  sendRoomMessageDeleted(roomId: string, messageId: string) {
    if (!roomId || !messageId) return;
    this.send('DELETE_ROOM_MESSAGE', { roomId, messageId });
  }

  subscribeToRoomPurged(roomId: string, callback: () => void): () => void {
    if (!this.roomPurgedListeners.has(roomId)) {
      this.roomPurgedListeners.set(roomId, new Set());
    }
    this.roomPurgedListeners.get(roomId)!.add(callback);
    return () => {
      this.roomPurgedListeners.get(roomId)?.delete(callback);
    };
  }

  subscribeToRoomMessageDeleted(roomId: string, callback: (messageId: string) => void): () => void {
    if (!this.roomMessageDeletedListeners.has(roomId)) {
      this.roomMessageDeletedListeners.set(roomId, new Set());
    }
    this.roomMessageDeletedListeners.get(roomId)!.add(callback);
    return () => {
      this.roomMessageDeletedListeners.get(roomId)?.delete(callback);
    };
  }

  // Subscription helpers
  subscribeToRoom(
    roomId: string,
    onMessage: MessageCallback,
    onHistory?: HistoryCallback
  ): () => void {
    if (!this.messageListeners.has(roomId)) {
      this.messageListeners.set(roomId, new Set());
    }
    this.messageListeners.get(roomId)!.add(onMessage);

    if (onHistory) {
      if (!this.historyListeners.has(roomId)) {
        this.historyListeners.set(roomId, new Set());
      }
      this.historyListeners.get(roomId)!.add(onHistory);
    }

    return () => {
      this.messageListeners.get(roomId)?.delete(onMessage);
      if (onHistory) {
        this.historyListeners.get(roomId)?.delete(onHistory);
      }
    };
  }

  subscribeToPresence(roomId: string, callback: PresenceCallback): () => void {
    if (!this.presenceListeners.has(roomId)) {
      this.presenceListeners.set(roomId, new Set());
    }
    this.presenceListeners.get(roomId)!.add(callback);

    const cached = this.latestRoomPresence.get(roomId);
    if (cached && cached.users.length > 0) {
      try {
        callback(cached.count, cached.users);
      } catch {}
    }

    return () => {
      this.presenceListeners.get(roomId)?.delete(callback);
    };
  }

  subscribeToGlobalPresence(callback: GlobalPresenceCallback): () => void {
    this.globalPresenceListeners.add(callback);
    if (this.latestGlobalUsers.length > 0) {
      try {
        callback(this.latestGlobalUsers);
      } catch {}
    }
    return () => {
      this.globalPresenceListeners.delete(callback);
    };
  }

  subscribeToUserProfile(userId: string, callback: ProfileCallback): () => void {
    if (!this.profileListeners.has(userId)) {
      this.profileListeners.set(userId, new Set());
    }
    this.profileListeners.get(userId)!.add(callback);

    return () => {
      this.profileListeners.get(userId)?.delete(callback);
    };
  }

  subscribeToAdminEvents(callback: AdminEventCallback): () => void {
    this.adminEventListeners.add(callback);
    return () => {
      this.adminEventListeners.delete(callback);
    };
  }

  subscribeToDirectMessages(
    convId: string,
    callback: DirectMessageCallback
  ): () => void {
    if (!this.directMessageListeners.has(convId)) {
      this.directMessageListeners.set(convId, new Set());
    }
    this.directMessageListeners.get(convId)!.add(callback);
    return () => {
      this.directMessageListeners.get(convId)?.delete(callback);
    };
  }

  subscribeToGlobalDirectMessages(callback: DirectMessageCallback): () => void {
    this.globalDirectMessageListeners.add(callback);
    return () => {
      this.globalDirectMessageListeners.delete(callback);
    };
  }

  subscribeToFriendRequests(callback: FriendReqCallback): () => void {
    this.friendReqListeners.add(callback);
    return () => {
      this.friendReqListeners.delete(callback);
    };
  }

  // Private Chat Realtime Typing Indicator via WebSocket
  sendPrivateTyping(
    senderId: string,
    senderName: string,
    targetUserId: string,
    isTyping: boolean,
    targetSessionId?: string
  ) {
    this.send('PRIVATE_TYPING', { senderId, senderName, targetUserId, targetSessionId, isTyping });

    // Local BroadcastChannel fallback for multi-tab testing
    if (typeof window !== 'undefined') {
      try {
        const bus = new BroadcastChannel('arab_egypt_chat_bus');
        bus.postMessage({
          type: 'PRIVATE_TYPING_BROADCAST',
          senderId,
          senderName,
          targetUserId,
          isTyping
        });
        bus.close();
      } catch {}
    }
  }

  subscribeToPrivateTyping(targetUserId: string, callback: PrivateTypingCallback): () => void {
    if (!this.privateTypingListeners.has(targetUserId)) {
      this.privateTypingListeners.set(targetUserId, new Set());
    }
    this.privateTypingListeners.get(targetUserId)!.add(callback);

    // Cross-tab broadcast listener
    let bus: BroadcastChannel | null = null;
    if (typeof window !== 'undefined') {
      try {
        bus = new BroadcastChannel('arab_egypt_chat_bus');
        bus.onmessage = (e) => {
          if (e.data?.type === 'PRIVATE_TYPING_BROADCAST' && e.data.senderId === targetUserId) {
            const recipientId = e.data.targetUserId;
            if (
              recipientId &&
              this.currentUser &&
              recipientId !== this.currentUser.id &&
              recipientId !== this.currentUser.sessionId
            ) {
              return;
            }
            callback(!!e.data.isTyping, e.data.senderName || '');
          }
        };
      } catch {}
    }

    return () => {
      this.privateTypingListeners.get(targetUserId)?.delete(callback);
      if (bus) bus.close();
    };
  }

  subscribeToAllPrivateTyping(
    callback: (senderId: string, senderName: string, isTyping: boolean) => void
  ): () => void {
    this.privateAllTypingListeners.add(callback);

    let bus: BroadcastChannel | null = null;
    if (typeof window !== 'undefined') {
      try {
        bus = new BroadcastChannel('arab_egypt_chat_bus');
        bus.onmessage = (e) => {
          if (e.data?.type === 'PRIVATE_TYPING_BROADCAST' && e.data.senderId) {
            const recipientId = e.data.targetUserId;
            if (
              recipientId &&
              this.currentUser &&
              recipientId !== this.currentUser.id &&
              recipientId !== this.currentUser.sessionId
            ) {
              return;
            }
            callback(e.data.senderId, e.data.senderName || '', !!e.data.isTyping);
          }
        };
      } catch {}
    }

    return () => {
      this.privateAllTypingListeners.delete(callback);
      if (bus) bus.close();
    };
  }

  private updateRoomTypingCache(roomId: string, userId: string, userName: string, isTyping: boolean) {
    if (!roomId || !userId) return;
    let roomMap = this.latestRoomTyping.get(roomId);
    if (isTyping) {
      if (!roomMap) {
        roomMap = new Map();
        this.latestRoomTyping.set(roomId, roomMap);
      }
      roomMap.set(userId, { id: userId, name: userName || 'عضو شات مصر', updatedAt: Date.now() });
    } else if (roomMap) {
      roomMap.delete(userId);
      if (roomMap.size === 0) {
        this.latestRoomTyping.delete(roomId);
      }
    }
  }

  private getAllRoomsTypingSnapshot(): { snapshot: AllRoomsTypingMap; pruned: boolean } {
    const now = Date.now();
    const snapshot: AllRoomsTypingMap = {};
    let pruned = false;
    this.latestRoomTyping.forEach((roomMap, rId) => {
      const list: { id: string; name: string }[] = [];
      roomMap.forEach((entry, uid) => {
        if (now - entry.updatedAt < 6000) {
          list.push({ id: entry.id, name: entry.name });
        } else {
          roomMap.delete(uid);
          pruned = true;
        }
      });
      if (list.length > 0) {
        snapshot[rId] = list;
      } else {
        this.latestRoomTyping.delete(rId);
      }
    });
    return { snapshot, pruned };
  }

  private emitAllRoomsTyping() {
    if (this.allRoomTypingListeners.size === 0) return;
    const { snapshot } = this.getAllRoomsTypingSnapshot();
    this.allRoomTypingListeners.forEach((cb) => {
      try {
        cb(snapshot);
      } catch {}
    });
  }

  subscribeToRoomTyping(roomId: string, callback: RoomTypingCallback): () => void {
    if (!this.roomTypingListeners.has(roomId)) {
      this.roomTypingListeners.set(roomId, new Set());
    }
    this.roomTypingListeners.get(roomId)!.add(callback);
    return () => {
      this.roomTypingListeners.get(roomId)?.delete(callback);
    };
  }

  subscribeToAllRoomsTyping(callback: (typingByRoom: AllRoomsTypingMap) => void): () => void {
    this.allRoomTypingListeners.add(callback);
    const { snapshot } = this.getAllRoomsTypingSnapshot();
    if (Object.keys(snapshot).length > 0) {
      callback(snapshot);
    }

    let bus: BroadcastChannel | null = null;
    if (typeof window !== 'undefined') {
      try {
        bus = new BroadcastChannel('arab_egypt_chat_bus');
        bus.onmessage = (e) => {
          if (e.data?.type === 'ROOM_TYPING_UPDATE' && e.data.roomId && e.data.user?.id) {
            this.updateRoomTypingCache(
              e.data.roomId,
              e.data.user.id,
              e.data.user.name || 'عضو شات مصر',
              !!e.data.isTyping
            );
            this.emitAllRoomsTyping();
          }
        };
      } catch {}
    }

    const sweepTimer = setInterval(() => {
      const { snapshot: freshSnapshot, pruned } = this.getAllRoomsTypingSnapshot();
      if (pruned) {
        this.allRoomTypingListeners.forEach((cb) => {
          try {
            cb(freshSnapshot);
          } catch {}
        });
      }
    }, 2000);

    return () => {
      clearInterval(sweepTimer);
      this.allRoomTypingListeners.delete(callback);
      if (bus) bus.close();
    };
  }

  subscribeToMessageReactions(roomId: string, callback: ReactionCallback): () => void {
    if (!this.reactionListeners.has(roomId)) {
      this.reactionListeners.set(roomId, new Set());
    }
    this.reactionListeners.get(roomId)!.add(callback);
    return () => {
      this.reactionListeners.get(roomId)?.delete(callback);
    };
  }

  subscribeToRoomMessagesRead(roomId: string, callback: ReadReceiptCallback): () => void {
    if (!this.roomReadListeners.has(roomId)) {
      this.roomReadListeners.set(roomId, new Set());
    }
    this.roomReadListeners.get(roomId)!.add(callback);
    return () => {
      this.roomReadListeners.get(roomId)?.delete(callback);
    };
  }

  subscribeToDirectMessagesRead(convId: string, callback: ReadReceiptCallback): () => void {
    if (!this.directReadListeners.has(convId)) {
      this.directReadListeners.set(convId, new Set());
    }
    this.directReadListeners.get(convId)!.add(callback);
    return () => {
      this.directReadListeners.get(convId)?.delete(callback);
    };
  }

  subscribeToUserNotifications(callback: (notification: any) => void): () => void {
    this.userNotificationListeners.add(callback);
    return () => {
      this.userNotificationListeners.delete(callback);
    };
  }

  subscribeToRoomPinnedMessage(roomId: string, callback: PinnedMessageCallback): () => void {
    if (!this.pinnedMessageListeners.has(roomId)) {
      this.pinnedMessageListeners.set(roomId, new Set());
    }
    this.pinnedMessageListeners.get(roomId)!.add(callback);
    return () => {
      this.pinnedMessageListeners.get(roomId)?.delete(callback);
    };
  }

  subscribeToRoomBackground(roomId: string, callback: (backgroundTheme: string) => void): () => void {
    if (!this.roomBackgroundListeners.has(roomId)) {
      this.roomBackgroundListeners.set(roomId, new Set());
    }
    this.roomBackgroundListeners.get(roomId)!.add(callback);
    if (this.latestRoomBackgrounds[roomId]) {
      callback(this.latestRoomBackgrounds[roomId]);
    }
    return () => {
      this.roomBackgroundListeners.get(roomId)?.delete(callback);
    };
  }

  subscribeToAllRoomBackgrounds(callback: (backgrounds: Record<string, string>) => void): () => void {
    this.allRoomBackgroundListeners.add(callback);
    if (Object.keys(this.latestRoomBackgrounds).length > 0) {
      callback({ ...this.latestRoomBackgrounds });
    }
    return () => {
      this.allRoomBackgroundListeners.delete(callback);
    };
  }

  subscribeToRoomLock(roomId: string, callback: (isLocked: boolean) => void): () => void {
    if (!this.roomLockListeners.has(roomId)) {
      this.roomLockListeners.set(roomId, new Set());
    }
    this.roomLockListeners.get(roomId)!.add(callback);
    if (Object.prototype.hasOwnProperty.call(this.latestRoomLocks, roomId)) {
      callback(Boolean(this.latestRoomLocks[roomId]));
    }
    return () => {
      this.roomLockListeners.get(roomId)?.delete(callback);
    };
  }

  subscribeToAllRoomLocks(callback: (locks: Record<string, boolean>) => void): () => void {
    this.allRoomLockListeners.add(callback);
    if (Object.keys(this.latestRoomLocks).length > 0) {
      callback({ ...this.latestRoomLocks });
    }
    return () => {
      this.allRoomLockListeners.delete(callback);
    };
  }

  sendConsentSignal(data: { kind: 'request' | 'response' | 'cancel'; targetUserId: string; payload: any }) {
    this.send('CONSENT_SIGNAL', data);
  }

  subscribeToConsentSignals(callback: (signal: { kind: 'request' | 'response' | 'cancel'; payload: any }) => void): () => void {
    this.consentSignalListeners.add(callback);
    return () => {
      this.consentSignalListeners.delete(callback);
    };
  }

  sendLiveAudioRaiseHand(roomId: string, userId: string, raised: boolean) {
    this.send('LIVE_AUDIO_RAISE_HAND', { roomId, userId, raised });
  }

  subscribeToLiveAudioStage(roomId: string, callback: (raisedHandUserIds: string[]) => void): () => void {
    if (!this.liveAudioStageListeners.has(roomId)) {
      this.liveAudioStageListeners.set(roomId, new Set());
    }
    this.liveAudioStageListeners.get(roomId)!.add(callback);
    return () => {
      this.liveAudioStageListeners.get(roomId)?.delete(callback);
    };
  }

  sendLiveAudioSpeakersUpdate(roomId: string, speakers: any[]) {
    this.send('LIVE_AUDIO_SPEAKERS_UPDATE', { roomId, speakers });
  }

  subscribeToLiveAudioSpeakers(roomId: string, callback: (speakers: any[]) => void): () => void {
    if (!this.liveAudioSpeakersListeners.has(roomId)) {
      this.liveAudioSpeakersListeners.set(roomId, new Set());
    }
    this.liveAudioSpeakersListeners.get(roomId)!.add(callback);
    return () => {
      this.liveAudioSpeakersListeners.get(roomId)?.delete(callback);
    };
  }

  sendLiveAudioSpeaking(roomId: string, userId: string, speaking: boolean) {
    this.send('LIVE_AUDIO_SPEAKING', { roomId, userId, speaking });
  }

  subscribeToLiveAudioSpeaking(
    roomId: string,
    callback: (data: { userId: string; speaking: boolean }) => void
  ): () => void {
    if (!this.liveAudioSpeakingListeners.has(roomId)) {
      this.liveAudioSpeakingListeners.set(roomId, new Set());
    }
    this.liveAudioSpeakingListeners.get(roomId)!.add(callback);
    return () => {
      this.liveAudioSpeakingListeners.get(roomId)?.delete(callback);
    };
  }

  sendLiveAudioSignal(roomId: string, targetUserId: string | undefined, signal: any) {
    this.send('LIVE_AUDIO_SIGNAL', { roomId, targetUserId, signal });
  }

  subscribeToLiveAudioSignal(roomId: string, callback: (signal: any) => void): () => void {
    if (!this.liveAudioSignalListeners.has(roomId)) {
      this.liveAudioSignalListeners.set(roomId, new Set());
    }
    this.liveAudioSignalListeners.get(roomId)!.add(callback);
    return () => {
      this.liveAudioSignalListeners.get(roomId)?.delete(callback);
    };
  }

  sendRoomClosed(roomId: string, closedBy?: string, reason?: string) {
    this.send('ROOM_CLOSED', { roomId, closedBy, reason: reason || 'تم إغلاق الغرفة بواسطة المضيف' });
  }

  subscribeToRoomClosed(callback: (data: { roomId: string; closedBy?: string; reason?: string }) => void): () => void {
    this.roomClosedListeners.add(callback);
    return () => {
      this.roomClosedListeners.delete(callback);
    };
  }

  sendLuxuryGiftBroadcast(roomId: string, giftData: any) {
    this.send('LUXURY_GIFT_BROADCAST', { roomId, giftData });
  }

  subscribeToLuxuryGiftBroadcasts(roomId: string, callback: (giftData: any) => void): () => void {
    if (!this.luxuryGiftListeners.has(roomId)) {
      this.luxuryGiftListeners.set(roomId, new Set());
    }
    this.luxuryGiftListeners.get(roomId)!.add(callback);
    return () => {
      this.luxuryGiftListeners.get(roomId)?.delete(callback);
    };
  }

  subscribeToGlobalUserJoined(
    callback: (user: { id: string; name: string; avatar?: string; role?: string; vipBadge?: string }) => void
  ): () => void {
    this.globalJoinListeners.add(callback);
    return () => {
      this.globalJoinListeners.delete(callback);
    };
  }

  subscribeToGlobalUserLeft(
    callback: (user: { id: string; name: string; avatar?: string; role?: string; vipBadge?: string }) => void
  ): () => void {
    this.globalLeaveListeners.add(callback);
    return () => {
      this.globalLeaveListeners.delete(callback);
    };
  }

  subscribeToRoomUserJoined(
    roomId: string,
    callback: (user: { id: string; name: string; avatar?: string; role?: string; vipBadge?: string }, eventId?: string) => void
  ): () => void {
    if (!this.roomUserJoinedListeners.has(roomId)) {
      this.roomUserJoinedListeners.set(roomId, new Set());
    }
    this.roomUserJoinedListeners.get(roomId)!.add(callback);
    return () => {
      this.roomUserJoinedListeners.get(roomId)?.delete(callback);
    };
  }

  subscribeToAllRoomLastMessages(
    callback: (lastMessages: Record<string, { senderName: string; content: string; type?: string; timestamp: number }>) => void
  ): () => void {
    this.allRoomLastMessageListeners.add(callback);
    if (Object.keys(this.latestRoomLastMessages).length > 0) {
      callback({ ...this.latestRoomLastMessages });
    }
    return () => {
      this.allRoomLastMessageListeners.delete(callback);
    };
  }

  sendAppUpdateNotice(notice: { version?: string; message?: string; pushedBy?: string }) {
    this.send('APP_UPDATE_NOTICE', notice);
  }

  subscribeToAppUpdateNotices(
    callback: (notice: { version: string; message: string; pushedBy: string; timestamp: number }) => void
  ): () => void {
    this.appUpdateNoticeListeners.add(callback);
    if (this.latestAppUpdateNotice) {
      callback(this.latestAppUpdateNotice);
    }
    return () => {
      this.appUpdateNoticeListeners.delete(callback);
    };
  }

  sendTicTacToeSignal(targetUserId: string, signal: any) {
    this.send('TICTACTOE_SIGNAL', { targetUserId, signal });
  }

  subscribeToTicTacToeSignals(callback: (signal: any) => void): () => void {
    this.ticTacToeSignalListeners.add(callback);
    return () => {
      this.ticTacToeSignalListeners.delete(callback);
    };
  }

  sendLudoInvite(targetUserId: string, invite: any) {
    this.send('LUDO_INVITE', { targetUserId, invite });
  }

  subscribeToLudoInvites(callback: (invite: any) => void): () => void {
    this.ludoInviteListeners.add(callback);
    return () => {
      this.ludoInviteListeners.delete(callback);
    };
  }

  sendLudoAccept(hostId: string, accept: any) {
    this.send('LUDO_ACCEPT', { hostId, accept });
  }

  subscribeToLudoAccepts(callback: (accept: any) => void): () => void {
    this.ludoAcceptListeners.add(callback);
    return () => {
      this.ludoAcceptListeners.delete(callback);
    };
  }

  sendLudoSync(
    hostId: string,
    matchId: string,
    event: any,
    patch?: any,
    targetUserIds?: string[]
  ) {
    if (!matchId || !event) return;
    this.send('LUDO_SYNC', { hostId, matchId, event, patch: patch || null, targetUserIds });
  }

  subscribeToLudoSync(
    matchId: string,
    callback: (data: { matchId: string; hostId?: string; event: any; patch?: any }) => void
  ): () => void {
    if (!this.ludoSyncListeners.has(matchId)) {
      this.ludoSyncListeners.set(matchId, new Set());
    }
    this.ludoSyncListeners.get(matchId)!.add(callback);
    return () => {
      this.ludoSyncListeners.get(matchId)?.delete(callback);
    };
  }

  subscribeToForumUpdates(callback: (post: any) => void): () => void {
    this.forumUpdatedListeners.add(callback);
    return () => {
      this.forumUpdatedListeners.delete(callback);
    };
  }

  subscribeToStoriesUpdates(callback: (story: any) => void): () => void {
    this.storiesUpdatedListeners.add(callback);
    return () => {
      this.storiesUpdatedListeners.delete(callback);
    };
  }

  sendAdminTickerUpdate(ticker: any | null) {
    this.send('ADMIN_TICKER_UPDATE', { ticker });
  }

  subscribeToAdminTicker(callback: (ticker: any | null) => void): () => void {
    this.adminTickerListeners.add(callback);
    if (this.latestAdminTicker !== null) {
      callback(this.latestAdminTicker);
    }
    return () => {
      this.adminTickerListeners.delete(callback);
    };
  }

  sendOwnerBroadcastUpdate(broadcast: any | null) {
    this.latestOwnerBroadcast = broadcast;
    this.ownerBroadcastListeners.forEach((cb) => {
      try {
        cb(broadcast);
      } catch {}
    });
    this.send('OWNER_BROADCAST_UPDATE', { broadcast });
  }

  subscribeToOwnerBroadcast(callback: (broadcast: any | null) => void): () => void {
    this.ownerBroadcastListeners.add(callback);
    if (this.latestOwnerBroadcast !== null) {
      callback(this.latestOwnerBroadcast);
    }
    return () => {
      this.ownerBroadcastListeners.delete(callback);
    };
  }

  sendPromotionAnnounced(promotion: any) {
    if (!promotion) return;
    this.send('PROMOTION_ANNOUNCED', { promotion });
  }

  subscribeToPromotionAnnouncements(callback: (promotion: any) => void): () => void {
    this.promotionAnnouncedListeners.add(callback);
    return () => {
      this.promotionAnnouncedListeners.delete(callback);
    };
  }

  sendGlobalGiftBroadcast(data: { gift: any; senderName: string; recipientName: string; roomId?: string | null }) {
    this.send('GLOBAL_GIFT_BROADCAST', data);
  }

  subscribeToGlobalGiftBroadcasts(
    callback: (data: { gift: any; senderName: string; recipientName: string; roomId?: string | null; timestamp: number }) => void
  ): () => void {
    this.globalGiftListeners.add(callback);
    return () => {
      this.globalGiftListeners.delete(callback);
    };
  }

  sendChatGameUpdate(scopeId: string, state: any) {
    this.send('CHAT_GAME_UPDATE', { scopeId, state });
  }

  subscribeToChatGameUpdates(scopeId: string, callback: (state: any) => void): () => void {
    if (!this.chatGameListeners.has(scopeId)) {
      this.chatGameListeners.set(scopeId, new Set());
    }
    this.chatGameListeners.get(scopeId)!.add(callback);
    return () => {
      this.chatGameListeners.get(scopeId)?.delete(callback);
    };
  }

  subscribeToFriendEvents(
    callback: (event: {
      type: 'FRIENDS_LIST_UPDATED' | 'FRIEND_REMOVED' | 'FRIEND_REQUEST_RESOLVED' | 'FRIEND_ACCEPTED';
      userId?: string;
      friendId?: string;
      friendName?: string;
      friendAvatar?: string;
      friends?: any[];
      requestId?: string;
      status?: string;
    }) => void
  ): () => void {
    this.friendEventsListeners.add(callback);
    return () => {
      this.friendEventsListeners.delete(callback);
    };
  }

  subscribeToWhatsAppGroups(callback: (data: { group: any; removedMemberId?: string }) => void): () => void {
    this.whatsappGroupListeners.add(callback);
    return () => {
      this.whatsappGroupListeners.delete(callback);
    };
  }

  subscribeToWhatsAppGroupMessages(groupId: string, callback: (message: any) => void): () => void {
    if (!this.whatsappGroupMessageListeners.has(groupId)) {
      this.whatsappGroupMessageListeners.set(groupId, new Set());
    }
    this.whatsappGroupMessageListeners.get(groupId)!.add(callback);
    return () => {
      this.whatsappGroupMessageListeners.get(groupId)?.delete(callback);
    };
  }

  subscribeToLudoQueue(callback: (entries: any[]) => void): () => void {
    this.ludoQueueListeners.add(callback);
    if (this.latestLudoQueue.length > 0) {
      try {
        callback(this.latestLudoQueue);
      } catch {}
    }
    return () => {
      this.ludoQueueListeners.delete(callback);
    };
  }

  subscribeToLudoMatched(
    callback: (data: {
      matchId: string;
      hostId: string;
      opponentId: string;
      opponentName: string;
      opponentAvatar?: string;
      match?: any;
    }) => void
  ): () => void {
    this.ludoMatchedListeners.add(callback);
    return () => {
      this.ludoMatchedListeners.delete(callback);
    };
  }

  subscribeToLudoMatchUpdates(matchId: string, callback: (match: any) => void): () => void {
    if (!this.ludoMatchUpdatedListeners.has(matchId)) {
      this.ludoMatchUpdatedListeners.set(matchId, new Set());
    }
    this.ludoMatchUpdatedListeners.get(matchId)!.add(callback);
    return () => {
      this.ludoMatchUpdatedListeners.get(matchId)?.delete(callback);
    };
  }
}

export const realtimeSocket = new RealtimeSocketManager();
