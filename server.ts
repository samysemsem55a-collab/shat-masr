import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { createVerify } from 'node:crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const PORT = Number(process.env.PORT) || 3000;
// Firebase ID-token verification for WebSocket identity and authorization.
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'shatmasr-c7e60';
const PRIMARY_OWNER_EMAIL_SERVER = 'samielsayed555@gmail.com';
type VerifiedSocketIdentity = { uid: string; email: string; claims: Record<string, any>; guest?: boolean };
let firebaseSigningCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getFirebaseSigningCerts(): Promise<Record<string, string>> {
  if (firebaseSigningCerts && firebaseSigningCerts.expiresAt > Date.now()) return firebaseSigningCerts.certs;
  const response = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!response.ok) throw new Error('Unable to load Firebase signing certificates');
  const certs = await response.json() as Record<string, string>;
  const cacheControl = response.headers.get('cache-control') || '';
  const maxAge = Number(cacheControl.match(/max-age=(\\d+)/i)?.[1] || 3600);
  firebaseSigningCerts = { certs, expiresAt: Date.now() + Math.max(60, maxAge - 60) * 1000 };
  return certs;
}

async function verifyFirebaseIdToken(token: unknown): Promise<VerifiedSocketIdentity | null> {
  if (typeof token !== 'string' || token.split('.').length !== 3) return null;
  try {
    const [encodedHeader, encodedPayload, encodedSignature] = token.split('.');
    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    const claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
    const certs = await getFirebaseSigningCerts();
    const cert = certs[header.kid];
    if (!cert) return null;
    const verifier = createVerify('RSA-SHA256');
    verifier.update(encodedHeader + '.' + encodedPayload);
    verifier.end();
    if (!verifier.verify(cert, Buffer.from(encodedSignature, 'base64url'))) return null;
    const now = Math.floor(Date.now() / 1000);
    if (
      claims.aud !== FIREBASE_PROJECT_ID ||
      claims.iss !== 'https://securetoken.google.com/' + FIREBASE_PROJECT_ID ||
      typeof claims.sub !== 'string' || !claims.sub ||
      typeof claims.exp !== 'number' || claims.exp <= now ||
      typeof claims.iat !== 'number' || claims.iat > now + 60 ||
      typeof claims.auth_time !== 'number' || claims.auth_time > now + 60
    ) return null;
    return { uid: claims.sub, email: String(claims.email || '').toLowerCase(), claims };
  } catch (error) {
    console.warn('[WebSocket Auth] Firebase token verification failed:', error instanceof Error ? error.message : 'unknown');
    return null;
  }
}

const verifiedSocketUsers = new Map<WebSocket, VerifiedSocketIdentity>();
const pendingSocketAuth = new Map<WebSocket, Promise<VerifiedSocketIdentity | null>>();
function isSocketAdmin(ws: WebSocket): boolean {
  const identity = verifiedSocketUsers.get(ws);
  if (!identity) return false;
  const storedRole = usersStore.get(identity.uid)?.role;
  return (
    (identity.email === PRIMARY_OWNER_EMAIL_SERVER && identity.claims.email_verified === true) ||
    storedRole === 'owner' ||
    storedRole === 'admin' ||
    identity.claims.admin === true ||
    identity.claims.role === 'admin'
  );
}
function isSocketOwner(ws: WebSocket): boolean {
  const identity = verifiedSocketUsers.get(ws);
  return Boolean(identity && identity.email === PRIMARY_OWNER_EMAIL_SERVER && identity.claims.email_verified === true);
}
function rejectUnauthorized(ws: WebSocket, reason = 'UNAUTHORIZED'): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ACTION_REJECTED', reason }));
}

function requireHttpIdentity(req: Request, res: Response, next: () => void): void {
  const authorization = String(req.headers.authorization || '');
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  verifyFirebaseIdToken(token).then((identity) => {
    if (!identity) {
      res.status(401).json({ ok: false, error: 'AUTHENTICATION_REQUIRED' });
      return;
    }
    (req as any).verifiedFirebaseIdentity = identity;
    next();
  }).catch(() => {
    res.status(401).json({ ok: false, error: 'INVALID_FIREBASE_TOKEN' });
  });
}
function requireHttpAdmin(req: Request, res: Response, next: () => void): void {
  requireHttpIdentity(req, res, () => {
    const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
    const storedRole = usersStore.get(identity.uid)?.role;
    if (
      (identity.email === PRIMARY_OWNER_EMAIL_SERVER && identity.claims.email_verified === true) ||
      storedRole === 'owner' ||
      storedRole === 'admin' ||
      identity.claims.admin === true ||
      identity.claims.role === 'admin'
    ) {
      next();
    } else {
      res.status(403).json({ ok: false, error: 'ADMIN_ONLY' });
    }
  });
}
function requireHttpOwner(req: Request, res: Response, next: () => void): void {
  requireHttpIdentity(req, res, () => {
    const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
    if (identity.email === PRIMARY_OWNER_EMAIL_SERVER && identity.claims.email_verified === true) next();
    else res.status(403).json({ ok: false, error: 'OWNER_ONLY' });
  });
}


function computeServerBuildVersion(): string {
  try {
    const distHtml = path.resolve(__dirname, 'dist', 'index.html');
    if (fs.existsSync(distHtml)) {
      const stat = fs.statSync(distHtml);
      return `build-${Math.floor(stat.mtimeMs)}`;
    }
  } catch {}
  return `srv-${Date.now()}`;
}
const SERVER_BUILD_VERSION = computeServerBuildVersion();

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ limit: '15mb', extended: true }));
app.use(express.text({ type: 'text/plain' }));

// In-Memory Authoritative Real-Time Data Store
interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  senderRole: string;
  senderVipBadge: string;
  badges?: string[];
  type: string;
  isPrivate?: boolean;
  recipientId?: string;
  content: string;
  text?: string;
  gift?: any;
  replyTo?: any;
  audioDuration?: number;
  audioUrl?: string;
  voiceUrl?: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  stickerId?: string;
  stickerEmoji?: string;
  stickerLabel?: string;
  stickerAnimation?: string;
  reactions?: Record<string, number>;
  userReactions?: Record<string, string>;
  reactionUsers?: Record<string, string[]>;
  expiresAt?: number;
  createdAt: number;
  timestamp: number;
  status: 'sent' | 'delivered' | 'read';
}

const PUBLIC_MESSAGE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const DM_MESSAGE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const FORUM_POST_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const STORY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function isMessageExpired(msg: { expiresAt?: number; timestamp?: number; createdAt?: number }, defaultTtlMs: number): boolean {
  const now = Date.now();
  if (typeof msg.expiresAt === 'number' && msg.expiresAt > 0) {
    return msg.expiresAt <= now;
  }
  const baseTime = msg.timestamp || msg.createdAt || now;
  return now - baseTime > defaultTtlMs;
}

interface RoomOccupant {
  id: string;
  name: string;
  avatar: string;
  role: string;
  vipBadge: string;
  countryFlag?: string;
  isOnline: boolean;
  isBanned?: boolean;
  isMuted?: boolean;
  joinedAt: number;
  lastSeen?: number;
  sessionId?: string;
  isGuest?: boolean;
}

interface UserProfile {
  id: string;
  name: string;
  username: string;
  avatar: string;
  role: string;
  vipBadge: string;
  coins: number;
  earningsEgp: number;
  badges: string[];
  isBanned?: boolean;
  isMuted?: boolean;
  isGuest?: boolean;
  sessionId?: string;
}

interface PinnedRoomMessage {
  id: string;
  senderId?: string;
  senderName: string;
  content: string;
  pinnedBy?: string;
  pinnedAt: number;
}

// Stores
const messagesByRoom: Map<string, ChatMessage[]> = new Map();
const lastMessageByRoom: Map<string, { senderName: string; content: string; type?: string; timestamp: number }> = new Map();
const typingUsersByRoom: Map<string, Map<string, { userId: string; userName: string; updatedAt: number }>> = new Map();
const ROOM_TYPING_TTL_MS = 6000;
const pinnedMessageByRoom: Map<string, PinnedRoomMessage | null> = new Map();
const roomBackgroundByRoom: Map<string, string> = new Map();
const roomLockByRoom: Map<string, boolean> = new Map();
const directMessagesByConv: Map<string, any[]> = new Map();
const roomOccupants: Map<string, Map<string, RoomOccupant>> = new Map();
const usersStore: Map<string, UserProfile> = new Map();
const userReportsStore: any[] = [];
const lastAnnouncedJoinAt: Map<string, number> = new Map();
const GLOBAL_JOIN_COOLDOWN_MS = 4000;
const lastRoomUserJoinedAt: Map<string, number> = new Map();
const ROOM_USER_JOINED_COOLDOWN_MS = 8000;
let latestAppUpdateNotice: { version: string; message: string; pushedBy: string; timestamp: number } | null = null;
interface AdminTickerState {
  id: string;
  text: string;
  category: 'promotion' | 'announcement' | 'alert' | 'news' | 'promo';
  active: boolean;
  createdAt: number;
  expiresAt: number | null;
  createdBy: string;
  senderName?: string;
}
function isAdminTickerActive(t: AdminTickerState | null | undefined, nowMs = Date.now()): t is AdminTickerState {
  if (!t || !t.active || !t.text || !t.text.trim()) return false;
  if (typeof t.expiresAt === 'number' && t.expiresAt > 0 && t.expiresAt <= nowMs) return false;
  return true;
}
let currentAdminTicker: AdminTickerState | null = null;
const adminTickerOfflineQueue: AdminTickerState[] = [];
const deliveredTickerIdsByUser: Map<string, Set<string>> = new Map();

interface OwnerBroadcastState {
  id: string;
  message: string;
  senderId: string;
  senderName: string;
  timestamp: number;
  active: boolean;
}
let currentOwnerBroadcast: OwnerBroadcastState | null = null;

const socketToUser: Map<WebSocket, { userId: string; sessionId?: string; roomId?: string; lastHeartbeatAt?: number }> = new Map();
// Global map of connected sockets by userId
const connectedUsers: Map<string, { ws: WebSocket; user: UserProfile; lastSeen: number }> = new Map();

function getAllRoomsTypingSnapshot(): Record<string, { userId: string; userName: string }[]> {
  const now = Date.now();
  const snapshot: Record<string, { userId: string; userName: string }[]> = {};
  typingUsersByRoom.forEach((typersMap, rId) => {
    const active: { userId: string; userName: string }[] = [];
    typersMap.forEach((entry, uid) => {
      if (now - entry.updatedAt < ROOM_TYPING_TTL_MS) {
        active.push({ userId: entry.userId, userName: entry.userName });
      } else {
        typersMap.delete(uid);
      }
    });
    if (active.length > 0) {
      snapshot[rId] = active;
    } else if (typersMap.size === 0) {
      typingUsersByRoom.delete(rId);
    }
  });
  return snapshot;
}

function setRoomTypingState(
  roomId: string,
  userId: string,
  userName: string,
  isTyping: boolean,
  excludeWs?: WebSocket
) {
  if (!roomId || !userId) return;
  let roomTypers = typingUsersByRoom.get(roomId);
  if (isTyping) {
    if (!roomTypers) {
      roomTypers = new Map();
      typingUsersByRoom.set(roomId, roomTypers);
    }
    roomTypers.set(userId, {
      userId,
      userName: userName || 'عضو شات مصر',
      updatedAt: Date.now()
    });
  } else if (roomTypers) {
    const hadUser = roomTypers.delete(userId);
    if (roomTypers.size === 0) {
      typingUsersByRoom.delete(roomId);
    }
    if (!hadUser) return;
  } else {
    return;
  }

  broadcastToAll(
    {
      type: 'ROOM_TYPING_UPDATE',
      roomId,
      userId,
      userName: userName || '',
      isTyping: !!isTyping
    },
    excludeWs
  );
}

// 3s Room Typing TTL Sweep (cleans orphaned typers if client drops abruptly)
setInterval(() => {
  if (typingUsersByRoom.size === 0) return;
  const now = Date.now();
  typingUsersByRoom.forEach((typersMap, rId) => {
    typersMap.forEach((entry, uid) => {
      if (now - entry.updatedAt >= ROOM_TYPING_TTL_MS) {
        typersMap.delete(uid);
        broadcastToAll({
          type: 'ROOM_TYPING_UPDATE',
          roomId: rId,
          userId: uid,
          userName: entry.userName,
          isTyping: false
        });
      }
    });
    if (typersMap.size === 0) {
      typingUsersByRoom.delete(rId);
    }
  });
}, 3000);

// 10s WS Heartbeat Keepalive + 30s Stale User Timeout Sweep
setInterval(() => {
  const now = Date.now();
  let presenceChanged = false;

  wss.clients.forEach((client) => {
    const info = socketToUser.get(client);
    if (client.readyState === WebSocket.OPEN) {
      if (info?.lastHeartbeatAt && now - info.lastHeartbeatAt > 35000) {
        // Stale unresponsive client (>35s without heartbeat/pong)
        try {
          client.terminate();
        } catch {}
        return;
      }
      try {
        client.ping();
      } catch {}
    }
  });

  // Remove connectedUsers whose heartbeat/lastSeen exceeded 30s and whose socket is no longer open
  connectedUsers.forEach((entry, uid) => {
    const socketClosed = !entry.ws || entry.ws.readyState !== WebSocket.OPEN;
    if (socketClosed && now - entry.lastSeen > 30000) {
      connectedUsers.delete(uid);
      presenceChanged = true;
    }
  });

  // Clean room occupants whose socket is closed and inactive > 30s
  roomOccupants.forEach((occMap, rId) => {
    let roomChanged = false;
    occMap.forEach((occ, uid) => {
      const conn = connectedUsers.get(uid);
      const hasOpenConn = conn && conn.ws && conn.ws.readyState === WebSocket.OPEN;
      if (!hasOpenConn && now - (occ.joinedAt || 0) > 30000) {
        occMap.delete(uid);
        roomChanged = true;
        presenceChanged = true;
      }
    });
    if (roomChanged) {
      const list = Array.from(occMap.values());
      broadcastToRoom(rId, {
        type: 'PRESENCE_UPDATE',
        roomId: rId,
        count: list.length,
        users: list
      });
    }
  });

  if (presenceChanged) {
    broadcastToAll({
      type: 'GLOBAL_PRESENCE_UPDATE',
      users: getGlobalOnlineUsers(),
      onlineCount: getGlobalOnlineUsers().length
    });
  }
}, 10000);

// Periodic purge of expired public (24h) and direct (7d) messages
setInterval(() => {
  messagesByRoom.forEach((msgs, rId) => {
    const filtered = msgs.filter(m => !isMessageExpired(m, PUBLIC_MESSAGE_TTL_MS));
    if (filtered.length !== msgs.length) {
      messagesByRoom.set(rId, filtered);
    }
  });
  directMessagesByConv.forEach((msgs, convId) => {
    const filtered = msgs.filter(m => !isMessageExpired(m, DM_MESSAGE_TTL_MS));
    if (filtered.length !== msgs.length) {
      directMessagesByConv.set(convId, filtered);
    }
  });
}, 5 * 60 * 1000);

// Initialize default rooms: Only Egypt 1 and Egypt 2
const DEFAULT_ROOMS = ['room_egypt', 'room_egypt2'];
DEFAULT_ROOMS.forEach(roomId => {
  messagesByRoom.set(roomId, []);
  roomOccupants.set(roomId, new Map());
});

// Persist custom room background themes across restarts
const ROOM_BACKGROUNDS_FILE = path.resolve(__dirname, '.room-backgrounds.json');
try {
  if (fs.existsSync(ROOM_BACKGROUNDS_FILE)) {
    const rawBg = fs.readFileSync(ROOM_BACKGROUNDS_FILE, 'utf-8');
    const parsedBg = JSON.parse(rawBg);
    if (parsedBg && typeof parsedBg === 'object') {
      Object.entries(parsedBg).forEach(([rId, theme]) => {
        if (typeof theme === 'string' && theme && theme !== 'default') {
          roomBackgroundByRoom.set(rId, theme);
        }
      });
    }
  }
} catch {}

function persistRoomBackgrounds() {
  try {
    fs.writeFileSync(
      ROOM_BACKGROUNDS_FILE,
      JSON.stringify(Object.fromEntries(roomBackgroundByRoom), null, 2),
      'utf-8'
    );
  } catch {}
}

// Persist room lock states across restarts
const ROOM_LOCKS_FILE = path.resolve(__dirname, '.room-locks.json');
try {
  if (fs.existsSync(ROOM_LOCKS_FILE)) {
    const rawLocks = fs.readFileSync(ROOM_LOCKS_FILE, 'utf-8');
    const parsedLocks = JSON.parse(rawLocks);
    if (parsedLocks && typeof parsedLocks === 'object') {
      Object.entries(parsedLocks).forEach(([rId, locked]) => {
        if (locked === true) {
          roomLockByRoom.set(rId, true);
        }
      });
    }
  }
} catch {}

function persistRoomLocks() {
  try {
    fs.writeFileSync(
      ROOM_LOCKS_FILE,
      JSON.stringify(Object.fromEntries(roomLockByRoom), null, 2),
      'utf-8'
    );
  } catch {}
}

// Authoritative Monotonic Cumulative Visitors Counter (never decreases)
const VISITORS_STATS_FILE = path.resolve(__dirname, '.cumulative-visitors.json');
const BASE_VISITORS_COUNT = 0;
let cumulativeVisitorsCount = BASE_VISITORS_COUNT;
const recordedVisitTokens: Set<string> = new Set();

try {
  if (fs.existsSync(VISITORS_STATS_FILE)) {
    const raw = fs.readFileSync(VISITORS_STATS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (typeof parsed?.count === 'number' && !isNaN(parsed.count)) {
      cumulativeVisitorsCount = Math.max(BASE_VISITORS_COUNT, parsed.count);
    }
  }
} catch {}

function persistCumulativeVisitorsCount() {
  try {
    fs.writeFileSync(
      VISITORS_STATS_FILE,
      JSON.stringify({ count: cumulativeVisitorsCount, updatedAt: Date.now() }),
      'utf-8'
    );
  } catch {}
}

function raiseCumulativeVisitorsMonotonic(candidateCount: number, incrementBy: number = 0): boolean {
  const safeCandidate = Number.isFinite(candidateCount) ? Math.floor(candidateCount) : BASE_VISITORS_COUNT;
  const next = Math.max(cumulativeVisitorsCount, safeCandidate, BASE_VISITORS_COUNT) + Math.max(0, incrementBy);
  if (next > cumulativeVisitorsCount) {
    cumulativeVisitorsCount = next;
    persistCumulativeVisitorsCount();
    return true;
  }
  return false;
}

// WebSocket Server (explicit /ws upgrade handling so it never interferes with other routes)
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  try {
    const pathname = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
    // Leave other upgrade paths (such as /vite-hmr) for Vite's WebSocket listener
  } catch {
    socket.destroy();
  }
});

function broadcastToRoom(roomId: string, message: any, excludeWs?: WebSocket) {
  const data = JSON.stringify(message);
  wss.clients.forEach((client) => {
    if (client !== excludeWs && client.readyState === WebSocket.OPEN) {
      const info = socketToUser.get(client);
      if (info && info.roomId === roomId) {
        client.send(data);
      }
    }
  });
}

function broadcastToAll(message: any, excludeWs?: WebSocket) {
  const data = JSON.stringify(message);
  wss.clients.forEach((client) => {
    if (client !== excludeWs && client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  });
}

function sendToUser(targetUserId: string, message: any): boolean {
  const data = JSON.stringify(message);
  let sent = false;
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      const info = socketToUser.get(client);
      if (info && (info.userId === targetUserId || (info.sessionId && info.sessionId === targetUserId))) {
        client.send(data);
        sent = true;
      }
    }
  });
  return sent;
}

function getRoomOccupantsList(roomId: string): RoomOccupant[] {
  const occMap = roomOccupants.get(roomId);
  return occMap ? Array.from(occMap.values()) : [];
}

function getGlobalOnlineUsers(): RoomOccupant[] {
  const allUsersMap = new Map<string, RoomOccupant>();
  const now = Date.now();
  
  // 1. First add all currently registered connected sockets
  connectedUsers.forEach(({ user, lastSeen }, id) => {
    const isSocketOpen = Boolean(connectedUsers.get(id)?.ws && connectedUsers.get(id)?.ws.readyState === WebSocket.OPEN);
    if (!isSocketOpen && now - lastSeen > 45000) return;
    const effectiveLastSeen = isSocketOpen ? Math.max(lastSeen || 0, now - 5000) : lastSeen;
    allUsersMap.set(id, {
      id: user.id,
      name: user.name,
      avatar: user.avatar,
      role: user.role,
      vipBadge: user.vipBadge,
      countryFlag: (user as any).countryFlag || '🇪🇬',
      isOnline: true,
      isBanned: user.isBanned || false,
      isMuted: user.isMuted || false,
      joinedAt: effectiveLastSeen,
      lastSeen: effectiveLastSeen,
      sessionId: user.sessionId,
      isGuest: user.isGuest
    });
  });

  // 2. Also ensure any active room occupant is present
  roomOccupants.forEach((occupants) => {
    occupants.forEach((user, id) => {
      const conn = connectedUsers.get(id);
      const hasOpenSocket = Boolean(conn?.ws && conn.ws.readyState === WebSocket.OPEN);
      if (hasOpenSocket || now - (user.lastSeen || user.joinedAt || 0) <= 45000) {
        const effectiveLastSeen = hasOpenSocket
          ? Math.max(user.lastSeen || user.joinedAt || 0, now - 5000)
          : (user.lastSeen || user.joinedAt || now);
        allUsersMap.set(id, {
          ...allUsersMap.get(id),
          ...user,
          isOnline: true,
          lastSeen: effectiveLastSeen
        });
      }
    });
  });

  return Array.from(allUsersMap.values());
}

wss.on('connection', (ws: WebSocket) => {
  console.log('[WebSocket] Client connected. Total clients:', wss.clients.size);
  socketToUser.set(ws, { userId: '', lastHeartbeatAt: Date.now() });

  ws.on('pong', () => {
    const info = socketToUser.get(ws);
    const now = Date.now();
    if (info) {
      info.lastHeartbeatAt = now;
      if (info.userId) {
        const entry = connectedUsers.get(info.userId);
        if (entry) entry.lastSeen = now;
      }
    }
  });

  ws.send(JSON.stringify({
    type: 'CUMULATIVE_VISITORS_UPDATE',
    count: cumulativeVisitorsCount
  }));
  ws.send(JSON.stringify({
    type: 'ALL_ROOM_BACKGROUNDS',
    backgrounds: Object.fromEntries(roomBackgroundByRoom)
  }));
  ws.send(JSON.stringify({
    type: 'ALL_ROOM_LOCKS',
    locks: Object.fromEntries(roomLockByRoom)
  }));
  ws.send(JSON.stringify({
    type: 'ALL_ROOM_LAST_MESSAGES',
    lastMessages: Object.fromEntries(lastMessageByRoom)
  }));
  ws.send(JSON.stringify({
    type: 'ALL_ROOM_TYPING',
    typingByRoom: getAllRoomsTypingSnapshot()
  }));
  if (latestAppUpdateNotice) {
    ws.send(JSON.stringify({
      type: 'APP_UPDATE_NOTICE',
      notice: latestAppUpdateNotice
    }));
  }
  if (currentOwnerBroadcast && currentOwnerBroadcast.active) {
    ws.send(JSON.stringify({
      type: 'OWNER_BROADCAST_UPDATED',
      broadcast: currentOwnerBroadcast
    }));
  }

  ws.on('message', async (raw) => {
    try {
      const action = JSON.parse(raw.toString());
      const { type, payload } = action;

      // Authenticate registration and refresh before processing any state-changing event.
      if (type === 'USER_REGISTER') {
        const pending = (async (): Promise<VerifiedSocketIdentity | null> => {
          const submittedUser = payload?.user;
          const submittedId = String(submittedUser?.id || '');
          const identity = await verifyFirebaseIdToken(payload?.token);
          if (identity && identity.uid === submittedId) {
            verifiedSocketUsers.set(ws, identity);
            return identity;
          }
          // Guests have no Firebase account. Keep them in a non-privileged namespace.
          if (
            !payload?.token &&
            submittedUser?.isGuest === true &&
            (submittedId === 'usr_me' || /^(usr|guest)_[A-Za-z0-9_-]{4,}$/.test(submittedId))
          ) {
            const guestIdentity: VerifiedSocketIdentity = {
              uid: submittedId,
              email: '',
              claims: {},
              guest: true
            };
            verifiedSocketUsers.set(ws, guestIdentity);
            return guestIdentity;
          }
          return null;
        })();
        pendingSocketAuth.set(ws, pending);
        const identity = await pending;
        pendingSocketAuth.delete(ws);
        if (!identity) {
          rejectUnauthorized(ws, 'INVALID_FIREBASE_TOKEN');
          ws.close(4003, 'Authentication required');
          return;
        }
      } else if (type === 'TOKEN_REFRESH') {
        const identity = await verifyFirebaseIdToken(payload?.token);
        const currentIdentity = verifiedSocketUsers.get(ws);
        if (!identity || !currentIdentity || identity.uid !== currentIdentity.uid || payload?.userId !== currentIdentity.uid) {
          rejectUnauthorized(ws, 'INVALID_FIREBASE_TOKEN');
          ws.close(4003, 'Authentication required');
          return;
        }
        verifiedSocketUsers.set(ws, identity);
      } else if (!['PING', 'HEARTBEAT'].includes(type)) {
        if (!verifiedSocketUsers.has(ws)) {
          const pending = pendingSocketAuth.get(ws);
          if (pending) await pending;
        }
        if (!verifiedSocketUsers.has(ws)) {
          rejectUnauthorized(ws, 'AUTHENTICATION_REQUIRED');
          return;
        }
      }

      const msgInfo = socketToUser.get(ws);
      if (msgInfo) {
        msgInfo.lastHeartbeatAt = Date.now();
        if (msgInfo.userId) {
          const entry = connectedUsers.get(msgInfo.userId);
          if (entry) entry.lastSeen = Date.now();
        }
      }

      switch (type) {
        case 'PING': {
          ws.send(JSON.stringify({ type: 'PONG', timestamp: Date.now() }));
          break;
        }

        case 'HEARTBEAT': {
          const uid = msgInfo?.userId;
          const now = Date.now();
          if (uid) {
            const entry = connectedUsers.get(uid);
            if (entry) entry.lastSeen = now;
            if (msgInfo?.roomId) {
              const occ = roomOccupants.get(msgInfo.roomId)?.get(uid);
              if (occ) {
                occ.joinedAt = now;
                occ.lastSeen = now;
              }
            }
          }
          ws.send(JSON.stringify({ type: 'HEARTBEAT_ACK', timestamp: now }));
          break;
        }

        case 'TOKEN_REFRESH': {
          ws.send(JSON.stringify({ type: 'TOKEN_REFRESH_ACK', timestamp: Date.now() }));
          break;
        }

        case 'USER_REGISTER': {
          const user: UserProfile = payload.user;
          const identity = verifiedSocketUsers.get(ws);
          if (user && identity && user.id === identity.uid) {
            const existing = usersStore.get(identity.uid);
            const existingIsOwner = isSocketOwner(ws);
            const activeTempBan = typeof existing?.bannedUntil === 'number' && existing.bannedUntil > Date.now();
            if (!existingIsOwner && (existing?.isBanned || activeTempBan)) {
              rejectUnauthorized(ws, 'ACCOUNT_BANNED');
              ws.close(4003, 'Account banned');
              return;
            }
            if (existing?.bannedUntil && existing.bannedUntil <= Date.now()) {
              existing.bannedUntil = null;
              existing.banReason = '';
              existing.isBanned = false;
            }
            const allowedStoredRoles = ['admin', 'vip_diamond', 'vip_gold', 'vip_silver', 'vip_bronze', 'member'];
            const trustedRole = existingIsOwner
              ? 'owner'
              : identity.guest
              ? 'guest'
              : (identity.claims.admin === true || identity.claims.role === 'admin' || existing?.role === 'admin')
              ? 'admin'
              : allowedStoredRoles.includes(String(existing?.role || ''))
              ? existing!.role
              : 'member';
            const merged = {
              ...existing,
              ...user,
              id: identity.uid,
              email: identity.email || '',
              isEmailVerified: identity.claims.email_verified === true,
              role: trustedRole,
              coins: existing?.coins ?? 0,
              earningsEgp: existing?.earningsEgp ?? 0,
              isBanned: existing?.isBanned ?? false,
              isMuted: existing?.isMuted ?? false
            };
            usersStore.set(identity.uid, merged);
            const prevInfo = socketToUser.get(ws);
            socketToUser.set(ws, { userId: identity.uid, sessionId: user.sessionId, roomId: prevInfo?.roomId, lastHeartbeatAt: Date.now() });
            const wasAlreadyConnected = connectedUsers.has(identity.uid);
            connectedUsers.set(identity.uid, { ws, user: merged, lastSeen: Date.now() });

            // Announce a genuine new login once; socket reconnects and extra tabs do not create fake join alerts.
            const cleanName = typeof merged.name === 'string' ? merged.name.trim() : '';
            const isValidJoinUser = cleanName.length >= 2;
            const nowMs = Date.now();
            const lastJoinMs = lastAnnouncedJoinAt.get(merged.id) || 0;
            if (!wasAlreadyConnected && isValidJoinUser && nowMs - lastJoinMs > GLOBAL_JOIN_COOLDOWN_MS) {
              lastAnnouncedJoinAt.set(merged.id, nowMs);
              broadcastToAll({
                type: 'GLOBAL_USER_JOINED',
                eventId: `join_${nowMs}_${merged.id}`,
                user: {
                  id: merged.id,
                  name: cleanName,
                  avatar: merged.avatar,
                  role: merged.role,
                  vipBadge: merged.vipBadge
                }
              }, ws);
            }

            // Deliver any non-expired direct messages targeting this user or their active sessionId
            directMessagesByConv.forEach((msgs, convId) => {
              const activeMsgs = msgs.filter(m => !isMessageExpired(m, DM_MESSAGE_TTL_MS));
              if (activeMsgs.length !== msgs.length) directMessagesByConv.set(convId, activeMsgs);
              activeMsgs.forEach((msg) => {
                const isForUser =
                  msg.recipientId === user.id ||
                  (user.sessionId && msg.recipientId === user.sessionId) ||
                  msg.senderId === user.id;
                if (isForUser && ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({
                    type: 'NEW_DIRECT_MESSAGE',
                    convId,
                    message: msg
                  }));
                }
              });
            });

            // Replay any pending friend requests targeting this user
            friendRequestsStoreMap.forEach((reqItem: any) => {
              if (!reqItem || reqItem.status !== 'pending') return;
              const targetMatches =
                reqItem.toId === user.id ||
                reqItem.receiverId === user.id ||
                (user.sessionId && (reqItem.toId === user.sessionId || reqItem.receiverId === user.sessionId));
              if (targetMatches && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({
                  type: 'NEW_FRIEND_REQUEST',
                  request: reqItem
                }));
              }
            });

            // Replay current friends list & WhatsApp groups snapshot to newly registered user
            const userFriends = friendsMapStore.get(user.id);
            if (Array.isArray(userFriends) && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({
                type: 'FRIENDS_LIST_UPDATED',
                userId: user.id,
                friends: userFriends
              }));
            }
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({
                type: 'LUDO_QUEUE_UPDATED',
                entries: getActiveLudoQueue()
              }));
            }

            // Broadcast real global online users & count to ALL connected clients
            broadcastToAll({
              type: 'GLOBAL_PRESENCE_UPDATE',
              users: getGlobalOnlineUsers(),
              onlineCount: getGlobalOnlineUsers().length
            });

            // Deliver active or missed offline admin ticker notifications (deduplicated per user)
            const nowTickerMs = Date.now();
            const seenSet = deliveredTickerIdsByUser.get(user.id) || new Set<string>();
            if (isAdminTickerActive(currentAdminTicker, nowTickerMs)) {
              seenSet.add(currentAdminTicker.id);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'ADMIN_TICKER_UPDATED', ticker: currentAdminTicker }));
              }
            } else {
              const queuedForUser = adminTickerOfflineQueue
                .filter((t) => isAdminTickerActive(t, nowTickerMs) && !seenSet.has(t.id))
                .slice(-1);
              if (queuedForUser.length > 0 && ws.readyState === WebSocket.OPEN) {
                const latestMissed = queuedForUser[queuedForUser.length - 1];
                seenSet.add(latestMissed.id);
                ws.send(JSON.stringify({ type: 'ADMIN_TICKER_UPDATED', ticker: latestMissed }));
              }
            }
            deliveredTickerIdsByUser.set(user.id, seenSet);
          }
          break;
        }

        case 'JOIN_ROOM': {
          const { roomId, user } = payload;
          const registeredSocketUser = socketToUser.get(ws)?.userId;
          if (!roomId || !user || !registeredSocketUser || user.id !== registeredSocketUser) {
            ws.send(JSON.stringify({ type: 'ACTION_REJECTED', reason: 'UNAUTHORIZED_ROOM_JOIN' }));
            return;
          }

          // Clean up prior room membership if this socket switches rooms directly
          const prevSocketInfo = socketToUser.get(ws);
          if (prevSocketInfo?.roomId && prevSocketInfo.roomId !== roomId) {
            const oldOccMap = roomOccupants.get(prevSocketInfo.roomId);
            if (oldOccMap && oldOccMap.has(user.id)) {
              const departing = oldOccMap.get(user.id);
              setRoomTypingState(prevSocketInfo.roomId, user.id, departing?.name || user.name || '', false, ws);
              oldOccMap.delete(user.id);
              const oldList = Array.from(oldOccMap.values());
              broadcastToRoom(prevSocketInfo.roomId, {
                type: 'PRESENCE_UPDATE',
                roomId: prevSocketInfo.roomId,
                count: oldList.length,
                users: oldList
              });
            }
          }

          let occMap = roomOccupants.get(roomId);
          if (!occMap) {
            occMap = new Map();
            roomOccupants.set(roomId, occMap);
          }

          const joinTs = Date.now();
          const wasAlreadyInRoom = occMap.has(user.id);
          // Register occupant
          const occupant: RoomOccupant = {
            id: user.id,
            name: user.name,
            avatar: user.avatar,
            role: user.role,
            vipBadge: user.vipBadge,
            countryFlag: user.countryFlag || '🇪🇬',
            isOnline: true,
            isBanned: user.isBanned || false,
            isMuted: user.isMuted || false,
            joinedAt: joinTs,
            lastSeen: joinTs,
            sessionId: user.sessionId,
            isGuest: user.isGuest
          };
          occMap.set(user.id, occupant);

          const prevStoredUser = usersStore.get(user.id);
          const mergedUser = { ...prevStoredUser, ...user };
          usersStore.set(user.id, mergedUser);
          connectedUsers.set(user.id, { ws, user: mergedUser, lastSeen: joinTs });
          socketToUser.set(ws, { userId: user.id, sessionId: user.sessionId, roomId, lastHeartbeatAt: joinTs });

          // Send existing non-expired room history (24h TTL, latest 100 for fast open)
          const rawHistory = messagesByRoom.get(roomId) || [];
          const history = rawHistory.filter(m => !isMessageExpired(m, PUBLIC_MESSAGE_TTL_MS));
          if (history.length !== rawHistory.length) messagesByRoom.set(roomId, history);
          ws.send(JSON.stringify({
            type: 'ROOM_HISTORY',
            roomId,
            messages: history.slice(-100)
          }));

          // Send active pinned message for this room if any
          const currentPinned = pinnedMessageByRoom.get(roomId) || null;
          ws.send(JSON.stringify({
            type: 'ROOM_PINNED_MESSAGE',
            roomId,
            pinnedMessage: currentPinned
          }));

          // Send custom room background theme if set
          const currentBg = roomBackgroundByRoom.get(roomId) || 'default';
          ws.send(JSON.stringify({
            type: 'ROOM_BACKGROUND_UPDATED',
            roomId,
            backgroundTheme: currentBg
          }));

          // Send current room lock state
          ws.send(JSON.stringify({
            type: 'ROOM_LOCK_UPDATED',
            roomId,
            isLocked: Boolean(roomLockByRoom.get(roomId))
          }));

          // Broadcast updated presence to all clients in room
          const occupantsList = Array.from(occMap.values());
          broadcastToRoom(roomId, {
            type: 'PRESENCE_UPDATE',
            roomId,
            count: occupantsList.length,
            users: occupantsList
          });

          // Broadcast room entry notification immediately to other occupants currently in the room
          const cleanJoinName = typeof user.name === 'string' ? user.name.trim() : '';
          const roomJoinKey = `${roomId}::${user.id}`;
          const lastRoomJoinTs = lastRoomUserJoinedAt.get(roomJoinKey) || 0;
          if (cleanJoinName && (!wasAlreadyInRoom || joinTs - lastRoomJoinTs >= ROOM_USER_JOINED_COOLDOWN_MS)) {
            lastRoomUserJoinedAt.set(roomJoinKey, joinTs);
            broadcastToRoom(roomId, {
              type: 'ROOM_USER_JOINED',
              eventId: `rjoin_${joinTs}_${roomId}_${user.id}`,
              roomId,
              user: {
                id: user.id,
                name: cleanJoinName,
                avatar: user.avatar || '',
                role: user.role,
                vipBadge: user.vipBadge
              }
            }, ws);
          }

          // Broadcast global presence
          broadcastToAll({
            type: 'GLOBAL_PRESENCE_UPDATE',
            users: getGlobalOnlineUsers(),
            onlineCount: getGlobalOnlineUsers().length
          });

          // Announce room entry globally if not recently announced (includes guests and observers)
          const isValidRoomJoiner = cleanJoinName.length >= 2;
          const joinNow = Date.now();
          const lastRoomJoinAnnounce = lastAnnouncedJoinAt.get(user.id) || 0;
          if (isValidRoomJoiner && joinNow - lastRoomJoinAnnounce > GLOBAL_JOIN_COOLDOWN_MS) {
            lastAnnouncedJoinAt.set(user.id, joinNow);
            broadcastToAll({
              type: 'GLOBAL_USER_JOINED',
              eventId: `join_${joinNow}_${user.id}`,
              user: {
                id: user.id,
                name: cleanJoinName,
                avatar: user.avatar,
                role: user.role,
                vipBadge: user.vipBadge
              }
            }, ws);
          }

          console.log(`[Join] User ${user.name} (${user.id}) joined ${roomId}. Room count: ${occupantsList.length}`);
          break;
        }

        case 'LEAVE_ROOM': {
          const { roomId, userId } = payload;
          const sInfo = socketToUser.get(ws);
          if (sInfo && sInfo.roomId === roomId) {
            sInfo.roomId = undefined;
            sInfo.lastHeartbeatAt = Date.now();
          }
          if (roomId && userId) {
            const occMap = roomOccupants.get(roomId);
            const departingUser = occMap?.get(userId);
            setRoomTypingState(roomId, userId, departingUser?.name || '', false, ws);
            if (occMap && occMap.has(userId)) {
              occMap.delete(userId);
              const list = Array.from(occMap.values());
              broadcastToRoom(roomId, {
                type: 'PRESENCE_UPDATE',
                roomId,
                count: list.length,
                users: list
              });
              broadcastToAll({
                type: 'GLOBAL_PRESENCE_UPDATE',
                users: getGlobalOnlineUsers(),
                onlineCount: getGlobalOnlineUsers().length
              });
            }
          }
          break;
        }

        case 'SEND_MESSAGE': {
          const { roomId, message } = payload;
          const registeredSocketUser = socketToUser.get(ws)?.userId;
          if (!roomId || !message || !registeredSocketUser || message.senderId !== registeredSocketUser || socketToUser.get(ws)?.roomId !== roomId) {
            ws.send(JSON.stringify({ type: 'MESSAGE_REJECTED', reason: 'UNAUTHORIZED_SENDER' }));
            return;
          }
          // Private messages must use the participant-checked private messaging flow, never a public room broadcast.
          if (message.isPrivate || message.type === 'private') {
            ws.send(JSON.stringify({ type: 'MESSAGE_REJECTED', reason: 'PRIVATE_MESSAGE_REQUIRES_DIRECT_CHANNEL' }));
            return;
          }

          // Check if user is banned or muted in server state
          const existingUser = usersStore.get(message.senderId);
          const isTempBanned = typeof existingUser?.bannedUntil === 'number' && existingUser.bannedUntil > Date.now();
          if (existingUser?.isBanned || isTempBanned || existingUser?.isMuted || (typeof existingUser?.mutedUntil === 'number' && existingUser.mutedUntil > Date.now())) {
            ws.send(JSON.stringify({
              type: 'MESSAGE_REJECTED',
              reason: existingUser.isBanned || isTempBanned ? 'حسابك محظور' : 'أنت مكتوم بواسطة الإدارة'
            }));
            return;
          }

          let roomMsgs = messagesByRoom.get(roomId);
          if (!roomMsgs) {
            roomMsgs = [];
            messagesByRoom.set(roomId, roomMsgs);
          }

          const completeMsg: ChatMessage = {
            id: message.id || `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            roomId,
            senderId: message.senderId,
            senderName: message.senderName,
            senderAvatar: message.senderAvatar,
            senderRole: message.senderRole,
            senderVipBadge: message.senderVipBadge,
            badges: message.badges || [],
            type: message.type || 'text',
            isPrivate: !!message.isPrivate || message.type === 'private',
            recipientId: message.recipientId,
            content: message.content || message.text || '',
            text: message.text || message.content || '',
            gift: message.gift,
            replyTo: message.replyTo,
            audioDuration: message.audioDuration,
            audioUrl: message.audioUrl,
            voiceUrl: message.voiceUrl,
            mediaUrl: message.mediaUrl,
            mediaType: message.mediaType,
            stickerId: message.stickerId,
            stickerEmoji: message.stickerEmoji,
            stickerLabel: message.stickerLabel,
            stickerAnimation: message.stickerAnimation,
            reactions: message.reactions || {},
            userReactions: message.userReactions || {},
            reactionUsers: message.reactionUsers || {},
            expiresAt: message.expiresAt || ((message.createdAt || Date.now()) + PUBLIC_MESSAGE_TTL_MS),
            createdAt: message.createdAt || Date.now(),
            timestamp: message.timestamp || Date.now(),
            status: message.status || ((message.isPrivate || message.type === 'private') ? 'sent' : 'read')
          };

          roomMsgs.push(completeMsg);
          if (roomMsgs.length > 200) roomMsgs.shift(); // keep last 200

          // Clear sender's active typing indicator immediately when message is sent
          if (completeMsg.senderId) {
            setRoomTypingState(roomId, completeMsg.senderId, completeMsg.senderName || '', false, ws);
          }

          // Broadcast to everyone in that room (including sender for confirmation)
          broadcastToRoom(roomId, {
            type: 'NEW_MESSAGE',
            roomId,
            message: completeMsg
          });

          // Update & broadcast latest room message summary for lobby room cards
          if (completeMsg.type !== 'system_welcome' && !completeMsg.isPrivate) {
            const previewContent =
              completeMsg.type === 'gift' && completeMsg.gift?.name
                ? `🎁 أرسل ${completeMsg.gift.name}`
                : completeMsg.type === 'voice'
                ? '🎤 رسالة صوتية'
                : completeMsg.type === 'image'
                ? '📷 صورة'
                : completeMsg.type === 'video'
                ? '🎬 فيديو'
                : completeMsg.type === 'sticker'
                ? `${completeMsg.stickerEmoji || ''} ${completeMsg.stickerLabel || 'ملصق'}`.trim()
                : completeMsg.content || completeMsg.text || '';
            if (previewContent) {
              const lastMsgSummary = {
                senderName: completeMsg.senderName || 'عضو',
                content: previewContent.slice(0, 120),
                type: completeMsg.type,
                timestamp: completeMsg.timestamp
              };
              lastMessageByRoom.set(roomId, lastMsgSummary);
              broadcastToAll({
                type: 'ROOM_LAST_MESSAGE_UPDATED',
                roomId,
                lastMessage: lastMsgSummary
              });
            }
          }

          console.log(`[Message] ${completeMsg.senderName} in ${roomId}: ${completeMsg.content.substring(0, 30)}`);
          break;
        }

        case 'MESSAGE_REACTION': {
          const { roomId, messageId, reactions, userReactions, reactionUsers } = payload;
          if (roomId && messageId) {
            const roomMsgs = messagesByRoom.get(roomId);
            if (roomMsgs) {
              const target = roomMsgs.find(m => m.id === messageId);
              if (target) {
                target.reactions = reactions || {};
                target.userReactions = userReactions || {};
                target.reactionUsers = reactionUsers || {};
              }
            }
            broadcastToRoom(roomId, {
              type: 'MESSAGE_REACTION_UPDATED',
              roomId,
              messageId,
              reactions: reactions || {},
              userReactions: userReactions || {},
              reactionUsers: reactionUsers || {}
            });
          }
          break;
        }

        case 'ROOM_MESSAGES_READ': {
          const { roomId, readerId, messageIds } = payload;
          if (roomId && Array.isArray(messageIds) && messageIds.length > 0) {
            const roomMsgs = messagesByRoom.get(roomId);
            if (roomMsgs) {
              roomMsgs.forEach(m => {
                if (messageIds.includes(m.id)) {
                  m.status = 'read';
                }
              });
            }
            broadcastToRoom(roomId, {
              type: 'ROOM_MESSAGES_READ_UPDATE',
              roomId,
              readerId,
              messageIds
            });
          }
          break;
        }

        case 'ROOM_TYPING': {
          const { roomId, userId, userName, isTyping } = payload || {};
          if (roomId && userId) {
            setRoomTypingState(roomId, userId, userName || '', !!isTyping, ws);
          }
          break;
        }

        case 'SET_PINNED_MESSAGE': {
          if (!isSocketAdmin(ws)) { rejectUnauthorized(ws, 'ADMIN_ONLY'); break; }
          const { roomId, pinnedMessage } = payload;
          if (!roomId) return;
          if (pinnedMessage && pinnedMessage.content) {
            const normalizedPin: PinnedRoomMessage = {
              id: pinnedMessage.id || `pin_${Date.now()}`,
              senderId: pinnedMessage.senderId,
              senderName: pinnedMessage.senderName || 'المشرف',
              content: String(pinnedMessage.content),
              pinnedBy: pinnedMessage.pinnedBy || 'المشرف',
              pinnedAt: pinnedMessage.pinnedAt || Date.now()
            };
            pinnedMessageByRoom.set(roomId, normalizedPin);
            broadcastToRoom(roomId, {
              type: 'ROOM_PINNED_MESSAGE',
              roomId,
              pinnedMessage: normalizedPin
            });
          } else {
            pinnedMessageByRoom.delete(roomId);
            broadcastToRoom(roomId, {
              type: 'ROOM_PINNED_MESSAGE',
              roomId,
              pinnedMessage: null
            });
          }
          break;
        }

        case 'UPDATE_ROOM_BACKGROUND': {
          if (!isSocketAdmin(ws)) { rejectUnauthorized(ws, 'ADMIN_ONLY'); break; }
          const { roomId, backgroundTheme } = payload || {};
          if (!roomId) return;
          const normalized = typeof backgroundTheme === 'string' && backgroundTheme.trim() && backgroundTheme !== 'default'
            ? backgroundTheme.trim()
            : 'default';
          if (normalized === 'default') {
            roomBackgroundByRoom.delete(roomId);
          } else {
            roomBackgroundByRoom.set(roomId, normalized);
          }
          persistRoomBackgrounds();
          broadcastToAll({
            type: 'ROOM_BACKGROUND_UPDATED',
            roomId,
            backgroundTheme: normalized
          });
          break;
        }

        case 'UPDATE_ROOM_LOCK': {
          if (!isSocketAdmin(ws)) { rejectUnauthorized(ws, 'ADMIN_ONLY'); break; }
          const { roomId, isLocked } = payload || {};
          if (!roomId) return;
          const nextLocked = Boolean(isLocked);
          if (nextLocked) {
            roomLockByRoom.set(roomId, true);
          } else {
            roomLockByRoom.delete(roomId);
          }
          persistRoomLocks();
          broadcastToAll({
            type: 'ROOM_LOCK_UPDATED',
            roomId,
            isLocked: nextLocked
          });
          break;
        }

        case 'UPDATE_PROFILE': {
          const user: UserProfile = payload.user;
          const authenticatedUserId = verifiedSocketUsers.get(ws)?.uid || '';
          if (user && user.id && (user.id === authenticatedUserId || isSocketAdmin(ws))) {
            const currentProfile = usersStore.get(user.id);
            const safeUser = isSocketAdmin(ws) ? user : {
              ...user,
              id: authenticatedUserId,
              role: currentProfile?.role || 'member',
              coins: currentProfile?.coins || 0,
              earningsEgp: currentProfile?.earningsEgp || 0,
              isBanned: currentProfile?.isBanned || false,
              isMuted: currentProfile?.isMuted || false
            };
            usersStore.set(user.id, {
              ...currentProfile,
              ...safeUser
            });

            // Update in room occupants
            roomOccupants.forEach((occupants) => {
              if (occupants.has(user.id)) {
                const prev = occupants.get(user.id)!;
                occupants.set(user.id, {
                  ...prev,
                  name: user.name || prev.name,
                  avatar: user.avatar || prev.avatar,
                  role: user.role || prev.role,
                  vipBadge: user.vipBadge || prev.vipBadge
                });
              }
            });

            broadcastToAll({
              type: 'USER_PROFILE_UPDATED',
              userId: user.id,
              user
            });

            broadcastToAll({
              type: 'GLOBAL_PRESENCE_UPDATE',
              users: getGlobalOnlineUsers()
            });
          }
          break;
        }

        case 'UPDATE_AVATAR': {
          const { userId, avatar } = payload;
          const authenticatedUserId = verifiedSocketUsers.get(ws)?.uid || '';
          if (userId && avatar && (String(userId) === authenticatedUserId || isSocketAdmin(ws))) {
            const user = usersStore.get(userId);
            if (user) {
              user.avatar = avatar;
              usersStore.set(userId, user);
            }

            roomOccupants.forEach((occupants, roomId) => {
              if (occupants.has(userId)) {
                const prev = occupants.get(userId)!;
                prev.avatar = avatar;
                broadcastToRoom(roomId, {
                  type: 'PRESENCE_UPDATE',
                  roomId,
                  count: occupants.size,
                  users: Array.from(occupants.values())
                });
              }
            });

            broadcastToAll({
              type: 'AVATAR_CHANGED',
              userId,
              avatar
            });
          }
          break;
        }

        case 'ADMIN_ACTION': {
          if (!isSocketAdmin(ws)) { rejectUnauthorized(ws, 'ADMIN_ONLY'); break; }
          const { targetUserId, updates } = payload || {};
          if (!targetUserId || !updates || typeof updates !== 'object' || Array.isArray(updates)) {
            rejectUnauthorized(ws, 'INVALID_ADMIN_ACTION');
            break;
          }

          const actorIsOwner = isSocketOwner(ws);
          const target = usersStore.get(String(targetUserId));
          const targetIsOwner = target?.role === 'owner' || String(target?.email || '').toLowerCase() === PRIMARY_OWNER_EMAIL_SERVER;
          const attemptsOwnerModeration = targetIsOwner && ['isBanned', 'bannedUntil', 'isMuted', 'mutedUntil', 'kickedAt'].some((key) => Object.prototype.hasOwnProperty.call(updates, key));
          if (attemptsOwnerModeration) {
            rejectUnauthorized(ws, 'PRIMARY_OWNER_PROTECTED');
            break;
          }
          const requestedRole = updates.role === undefined ? undefined : String(updates.role);
          const ownerOnlyFields = ['role', 'verified', 'coins', 'earningsEgp', 'badges'];
          const adminModerationFields = [
            'isBanned', 'bannedUntil', 'banReason', 'isMuted', 'mutedUntil',
            'muteReason', 'kickedAt', 'kickReason', 'warningsCount'
          ];
          const allowedFields = actorIsOwner
            ? new Set([
                ...ownerOnlyFields, ...adminModerationFields,
                'name', 'avatar', 'bio', 'countryFlag', 'status',
                'rank', 'vipBadge', 'nameColor', 'frameStyle'
              ])
            : new Set(adminModerationFields);

          if (targetIsOwner && !actorIsOwner) {
            rejectUnauthorized(ws, 'OWNER_ACCOUNT_PROTECTED');
            break;
          }
          if (requestedRole !== undefined && !actorIsOwner) {
            rejectUnauthorized(ws, 'OWNER_ROLE_CHANGE_ONLY');
            break;
          }
          if (requestedRole !== undefined && ![
            'guest', 'member', 'vip_bronze', 'vip_silver', 'vip_gold',
            'vip_diamond', 'admin', 'owner'
          ].includes(requestedRole)) {
            rejectUnauthorized(ws, 'INVALID_ROLE');
            break;
          }
          const updateKeys = Object.keys(updates);
          if (updateKeys.length === 0 || updateKeys.some((key) => !allowedFields.has(key))) {
            rejectUnauthorized(ws, 'FORBIDDEN_ADMIN_FIELDS');
            break;
          }
          if (requestedRole === 'owner' && !actorIsOwner) {
            rejectUnauthorized(ws, 'OWNER_ROLE_CHANGE_ONLY');
            break;
          }

          const current = target || {
            id: String(targetUserId),
            name: 'عضو',
            username: 'guest',
            avatar: '',
            role: 'member',
            vipBadge: '',
            coins: 0,
            earningsEgp: 0,
            badges: []
          };
          const safeUpdates = { ...updates };
          if (safeUpdates.isBanned === true) {
            safeUpdates.isMuted = false;
            safeUpdates.mutedUntil = null;
          }
          const updated = { ...current, ...safeUpdates };
          usersStore.set(String(targetUserId), updated);

          // Enforce moderation immediately for an already-connected target.
          if (safeUpdates.isBanned === true || (typeof safeUpdates.bannedUntil === 'number' && safeUpdates.bannedUntil > Date.now()) || safeUpdates.kickedAt) {
            const targetConnection = connectedUsers.get(String(targetUserId));
            if (targetConnection?.ws && targetConnection.ws.readyState === WebSocket.OPEN) {
              try {
                targetConnection.ws.send(JSON.stringify({ type: 'ACCOUNT_RESTRICTED', reason: safeUpdates.kickReason || safeUpdates.banReason || 'تم إنهاء جلستك بواسطة الإدارة' }));
                targetConnection.ws.close(4003, 'Account restricted');
              } catch {}
            }
            connectedUsers.delete(String(targetUserId));
            roomOccupants.forEach((occupants, roomId) => {
              if (occupants.delete(String(targetUserId))) {
                broadcastToRoom(roomId, { type: 'PRESENCE_UPDATE', roomId, count: occupants.size, users: Array.from(occupants.values()) });
              }
            });
          }

          roomOccupants.forEach((occupants, roomId) => {
            if (occupants.has(String(targetUserId))) {
              const occ = occupants.get(String(targetUserId))!;
              Object.assign(occ, safeUpdates);
              broadcastToRoom(roomId, {
                type: 'PRESENCE_UPDATE',
                roomId,
                count: occupants.size,
                users: Array.from(occupants.values())
              });
            }
          });

          broadcastToAll({
            type: 'ADMIN_EVENT',
            targetUserId: String(targetUserId),
            updates: safeUpdates
          });
          console.log(`[Admin Action] ${actorIsOwner ? 'OWNER' : 'ADMIN'} updated ${targetUserId}:`, safeUpdates);
          break;
        }

        case 'PAYMOB_CREDIT_COINS': {
          if (!isSocketAdmin(ws)) { rejectUnauthorized(ws, 'ADMIN_ONLY'); break; }
          const { userId, coinsToAdd, order } = payload;
          if (userId && coinsToAdd) {
            const current = usersStore.get(userId) || {
              id: userId,
              name: 'عضو',
              username: 'guest',
              avatar: '',
              role: 'member',
              vipBadge: '',
              coins: 0,
              earningsEgp: 0,
              badges: []
            };
            current.coins = (current.coins || 0) + coinsToAdd;
            usersStore.set(userId, current);

            broadcastToAll({
              type: 'USER_PROFILE_UPDATED',
              userId,
              user: current
            });

            ws.send(JSON.stringify({
              type: 'PAYMOB_SUCCESS_ACK',
              newCoins: current.coins,
              order
            }));
          }
          break;
        }

        case 'FRIEND_REQUEST': {
          const rawReq = payload?.request || payload;
          const fromId = String(rawReq?.fromUid || rawReq?.fromId || rawReq?.senderId || '');
          const toId = String(rawReq?.toUid || rawReq?.toId || rawReq?.receiverId || '');
          const registeredSenderId = socketToUser.get(ws)?.userId || '';
          if (rawReq && registeredSenderId && fromId === registeredSenderId && toId && (rawReq.id || (fromId && toId))) {
            const reqId = String(rawReq.id || `freq_${fromId}_${toId}`);
            const fromName = String(rawReq.fromName || rawReq.senderName || 'عضو شات مصر');
            const fromPhoto = String(rawReq.fromPhoto || rawReq.fromAvatar || rawReq.senderAvatar || '');
            const ts = Number(rawReq.timestamp || rawReq.createdAtMs || rawReq.createdAt) || Date.now();
            const normalized = {
              ...rawReq,
              id: reqId,
              fromUid: fromId,
              fromId,
              senderId: fromId,
              fromName,
              senderName: fromName,
              fromPhoto,
              fromAvatar: fromPhoto,
              senderAvatar: fromPhoto,
              toUid: toId,
              toId,
              receiverId: toId,
              status: rawReq.status || 'pending',
              createdAtMs: ts,
              createdAt: ts,
              timestamp: ts
            };
            friendRequestsStoreMap.set(reqId, normalized);
            persistFriendRequests();
            if (toId) {
              sendToUser(toId, {
                type: 'NEW_FRIEND_REQUEST',
                request: normalized
              });
            }
            sendToUser(fromId, { type: 'FRIEND_REQUEST_SENT', request: normalized });
          }
          break;
        }

        case 'DECLINE_FRIEND': {
          const { requestId, userId, friendId } = payload || {};
          const registeredUserId = socketToUser.get(ws)?.userId || '';
          const pendingRequest = friendRequestsStoreMap.get(String(requestId || ''));
          const expectedRecipient = String(pendingRequest?.toUid || pendingRequest?.toId || pendingRequest?.receiverId || '');
          const expectedSender = String(pendingRequest?.fromUid || pendingRequest?.fromId || pendingRequest?.senderId || '');
          if (
            registeredUserId &&
            String(userId || '') === registeredUserId &&
            String(friendId || '') === expectedSender &&
            expectedRecipient === registeredUserId
          ) {
            friendRequestsStoreMap.delete(String(requestId));
            persistFriendRequests();
            const now = Date.now();
            const recipientPacket = {
              type: 'FRIEND_REQUEST_RESOLVED',
              requestId: String(requestId),
              status: 'rejected',
              userId: registeredUserId,
              friendId: expectedSender,
              resolvedAt: now,
            };
            const senderPacket = {
              ...recipientPacket,
              userId: expectedSender,
              friendId: registeredUserId,
            };
            sendToUser(registeredUserId, recipientPacket);
            sendToUser(expectedSender, senderPacket);
          }
          break;
        }

        case 'ACCEPT_FRIEND': {
          const { requestId, userId, friendId, friendData, currentUserData } = payload || {};
          const registeredUserId = socketToUser.get(ws)?.userId || '';
          const pendingRequest = friendRequestsStoreMap.get(String(requestId || ''));
          const expectedRecipient = String(pendingRequest?.toUid || pendingRequest?.toId || pendingRequest?.receiverId || '');
          const expectedSender = String(pendingRequest?.fromUid || pendingRequest?.fromId || pendingRequest?.senderId || '');
          if (registeredUserId && String(userId || '') === registeredUserId && String(friendId || '') === expectedSender && expectedRecipient === registeredUserId) {
            applyMutualFriendAccept(String(requestId || ''), registeredUserId, expectedSender, friendData, currentUserData);
          }
          break;
        }

        case 'REMOVE_FRIEND': {
          const { userId, friendId } = payload || {};
          const registeredUserId = socketToUser.get(ws)?.userId || '';
          if (registeredUserId && String(userId || '') === registeredUserId && friendId) {
            applyMutualFriendRemove(registeredUserId, String(friendId));
          }
          break;
        }

        case 'USER_NOTIFICATION': {
          const notification = payload?.notification;
          if (notification && notification.targetUserId) {
            sendToUser(notification.targetUserId, {
              type: 'NEW_USER_NOTIFICATION',
              notification
            });
          }
          break;
        }

        case 'DIRECT_MESSAGE': {
          const { convId, message, recipientId, recipientSessionId } = payload;
          const registeredSenderId = socketToUser.get(ws)?.userId || '';
          if (message && registeredSenderId && String(message.senderId || '') === registeredSenderId) {
            const targetId = recipientId || message.recipientId;
            console.log(`[Direct Message] From ${message.senderName} (${message.senderId}) to ${targetId} in conv ${convId}`);

            // Cache recent direct messages with 30-day auto-expiration, preserving plaintext over ciphertext
            const enrichedDm = upsertDirectMessageInStore(convId, message);
            
            // 1. Direct delivery to recipient (by userId or active sessionId) and sender sockets
            if (targetId) {
              sendToUser(targetId, {
                type: 'NEW_DIRECT_MESSAGE',
                convId,
                message: enrichedDm
              });
              if (enrichedDm.senderId) {
                sendToUser(targetId, {
                  type: 'PRIVATE_TYPING_UPDATE',
                  senderId: enrichedDm.senderId,
                  senderName: enrichedDm.senderName || '',
                  targetUserId: targetId,
                  isTyping: false
                });
              }
            }
            // sendToUser matches both userId and sessionId. Sending to both aliases
            // would deliver the same message twice to a socket registered under both.
            if (!targetId && recipientSessionId) {
              sendToUser(String(recipientSessionId), {
                type: 'NEW_DIRECT_MESSAGE',
                convId,
                message: enrichedDm
              });
              if (enrichedDm.senderId) {
                sendToUser(String(recipientSessionId), {
                  type: 'PRIVATE_TYPING_UPDATE',
                  senderId: enrichedDm.senderId,
                  senderName: enrichedDm.senderName || '',
                  targetUserId: recipientSessionId,
                  isTyping: false
                });
              }
            }
            if (enrichedDm.senderId) {
              sendToUser(enrichedDm.senderId, {
                type: 'NEW_DIRECT_MESSAGE',
                convId,
                message: enrichedDm
              });
            }

            // Private messages must never be broadcast to unrelated connected users.
            if (targetId) sendToUser(String(targetId), { type: 'DIRECT_CHATS_UPDATED', convId, message: enrichedDm });
            if (enrichedDm.senderId) sendToUser(String(enrichedDm.senderId), { type: 'DIRECT_CHATS_UPDATED', convId, message: enrichedDm });
          }
          break;
        }

        case 'DIRECT_MESSAGE_READ': {
          const { convId, readerId, senderId, messageIds } = payload;
          const authenticatedReaderId = socketToUser.get(ws)?.userId || '';
          // A read receipt is private conversation metadata. Accept it only from
          // the authenticated reader and deliver it only to the other participant.
          if (
            convId &&
            authenticatedReaderId &&
            String(readerId || '') === authenticatedReaderId &&
            senderId &&
            String(senderId) !== authenticatedReaderId &&
            Array.isArray(messageIds) &&
            messageIds.length > 0
          ) {
            const convList = directMessagesByConv.get(convId);
            if (convList) {
              convList.forEach(m => {
                if (
                  messageIds.includes(m.id) &&
                  m.senderId === String(senderId) &&
                  (m.recipientId === authenticatedReaderId || m.senderId === authenticatedReaderId)
                ) {
                  m.status = 'read';
                }
              });
            }
            sendToUser(String(senderId), {
              type: 'DIRECT_MESSAGE_READ_UPDATE',
              convId,
              readerId: authenticatedReaderId,
              messageIds
            });
          }
          break;
        }

        case 'USER_REPORT': {
          const { report } = payload;
          if (report) {
            console.log(`[User Report] From ${report.reporterName} against ${report.reportedUserName}: ${report.reason}`);
            const fullReport = {
              ...report,
              id: report.id || `rep_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
              status: report.status || 'pending',
              timestamp: report.timestamp || Date.now()
            };
            userReportsStore.unshift(fullReport);
            if (userReportsStore.length > 200) userReportsStore.pop();
            broadcastToAll({
              type: 'ADMIN_REPORT_RECEIVED',
              report: fullReport
            });
            ws.send(JSON.stringify({
              type: 'REPORT_SUBMITTED_SUCCESS',
              message: 'تم استلام البلاغ بنجاح وجارٍ مراجعته من الإدارة'
            }));
          }
          break;
        }

        case 'CALL_SIGNAL': {
          const { targetUserId, signal } = payload || {};
          if (targetUserId && signal) {
            const delivered = sendToUser(targetUserId, {
              type: 'CALL_SIGNAL',
              signal
            });
            if (!delivered) {
              broadcastToAll({ type: 'CALL_SIGNAL', signal }, ws);
            }
          }
          break;
        }

        case 'CONSENT_SIGNAL': {
          const { targetUserId, kind, payload: consentPayload } = payload || {};
          if (targetUserId && kind && consentPayload) {
            const delivered = sendToUser(targetUserId, {
              type: 'CONSENT_SIGNAL',
              kind,
              payload: consentPayload
            });
            if (!delivered) {
              broadcastToAll({ type: 'CONSENT_SIGNAL', kind, payload: consentPayload }, ws);
            }
          }
          break;
        }

        case 'LUXURY_GIFT_BROADCAST': {
          const { roomId, giftData } = payload || {};
          if (roomId && giftData) {
            broadcastToRoom(roomId, {
              type: 'LUXURY_GIFT_BROADCAST',
              roomId,
              giftData
            }, ws);
          }
          break;
        }

        case 'GLOBAL_GIFT_BROADCAST': {
          const { gift, senderName, recipientName, roomId } = payload || {};
          if (gift && senderName && recipientName) {
            broadcastToAll({
              type: 'GLOBAL_GIFT_BROADCAST',
              gift,
              senderName,
              recipientName,
              roomId: roomId || null,
              timestamp: Date.now()
            }, ws);
          }
          break;
        }

        case 'CHAT_GAME_UPDATE': {
          const { scopeId, state } = payload || {};
          if (scopeId && state) {
            chatGamesStoreMap.set(scopeId, state);
            persistChatGames();
            broadcastToAll({
              type: 'CHAT_GAME_UPDATED',
              scopeId,
              state
            }, ws);
          }
          break;
        }

        case 'ADMIN_TICKER_UPDATE': {
          if (!isSocketAdmin(ws)) { rejectUnauthorized(ws, 'ADMIN_ONLY'); break; }
          const ticker = payload?.ticker as AdminTickerState | null;
          if (ticker && ticker.active && ticker.text) {
            currentAdminTicker = ticker;
            adminTickerOfflineQueue.push(ticker);
            if (adminTickerOfflineQueue.length > 12) adminTickerOfflineQueue.shift();
            connectedUsers.forEach((_entry, uid) => {
              const s = deliveredTickerIdsByUser.get(uid) || new Set<string>();
              s.add(ticker.id);
              deliveredTickerIdsByUser.set(uid, s);
            });
            persistAdminTicker();
            broadcastToAll({ type: 'ADMIN_TICKER_UPDATED', ticker });
          } else {
            currentAdminTicker = null;
            persistAdminTicker();
            broadcastToAll({ type: 'ADMIN_TICKER_UPDATED', ticker: null });
          }
          break;
        }

        case 'OWNER_BROADCAST_UPDATE': {
          if (!isSocketOwner(ws)) { rejectUnauthorized(ws, 'OWNER_ONLY'); break; }
          const b = payload?.broadcast as OwnerBroadcastState | null;
          if (b && b.active !== false && b.message && String(b.message).trim()) {
            currentOwnerBroadcast = {
              id: String(b.id || `bcast_${Date.now()}`),
              message: String(b.message).trim().slice(0, 1000),
              senderId: String(b.senderId || ''),
              senderName: String(b.senderName || 'الإدارة'),
              timestamp: Number(b.timestamp) || Date.now(),
              active: true,
            };
          } else {
            currentOwnerBroadcast = null;
          }
          persistOwnerBroadcast();
          broadcastToAll({
            type: 'OWNER_BROADCAST_UPDATED',
            broadcast: currentOwnerBroadcast,
          });
          break;
        }

        case 'PROMOTION_ANNOUNCED': {
          if (!isSocketAdmin(ws)) { rejectUnauthorized(ws, 'ADMIN_ONLY'); break; }
          const promotion = payload?.promotion || payload;
          if (!isSocketOwner(ws) && ['owner', 'super_admin'].includes(String(promotion?.newRole || ''))) {
            rejectUnauthorized(ws, 'OWNER_ROLE_CHANGE_ONLY');
            break;
          }
          if (promotion && promotion.userId) {
            const target = usersStore.get(promotion.userId);
            if (target) {
              if (promotion.newRole) target.role = promotion.newRole;
              if (promotion.vipBadge !== undefined) target.vipBadge = promotion.vipBadge;
              if (promotion.rank) (target as any).rank = promotion.rank;
              if (promotion.nameColor) (target as any).nameColor = promotion.nameColor;
              if (promotion.frameStyle) (target as any).frameStyle = promotion.frameStyle;
              usersStore.set(promotion.userId, target);
            }
            broadcastToAll({
              type: 'PROMOTION_ANNOUNCED',
              promotion,
            });
          }
          break;
        }

        case 'CLEAR_ROOM_MESSAGES': {
          if (!isSocketAdmin(ws)) { rejectUnauthorized(ws, 'ADMIN_ONLY'); break; }
          const { roomId } = payload || {};
          if (roomId) {
            messagesByRoom.set(roomId, []);
            broadcastToRoom(roomId, {
              type: 'ROOM_PURGED',
              roomId
            });
          }
          break;
        }

        case 'DELETE_ROOM_MESSAGE': {
          if (!isSocketAdmin(ws)) { rejectUnauthorized(ws, 'ADMIN_ONLY'); break; }
          const { roomId, messageId } = payload || {};
          if (roomId && messageId) {
            const roomMsgs = messagesByRoom.get(roomId);
            if (Array.isArray(roomMsgs)) {
              messagesByRoom.set(
                roomId,
                roomMsgs.filter((m: any) => m?.id !== messageId)
              );
            }
            broadcastToRoom(roomId, {
              type: 'ROOM_MESSAGE_DELETED',
              roomId,
              messageId
            });
          }
          break;
        }

        case 'PRIVATE_TYPING': {
          const { senderId, senderName, targetUserId, targetSessionId, isTyping } = payload || {};
          if (senderId && targetUserId) {
            const typingEvent = {
              type: 'PRIVATE_TYPING_UPDATE',
              senderId,
              senderName,
              targetUserId,
              isTyping: !!isTyping
            };
            const deliveredPrimary = sendToUser(targetUserId, typingEvent);
            const deliveredSession = targetSessionId ? sendToUser(targetSessionId, typingEvent) : false;
            if (!deliveredPrimary && !deliveredSession) {
              broadcastToAll(typingEvent, ws);
            }
          }
          break;
        }

        case 'REGISTER_VISIT': {
          const visitKey = String(payload?.visitToken || payload?.deviceId || '').trim();
          const clientHighest = Number(payload?.clientHighestCount) || BASE_VISITORS_COUNT;
          let shouldIncrement = false;
          if (visitKey && !recordedVisitTokens.has(visitKey)) {
            recordedVisitTokens.add(visitKey);
            if (recordedVisitTokens.size > 5000) {
              const first = recordedVisitTokens.values().next().value;
              if (first) recordedVisitTokens.delete(first);
            }
            shouldIncrement = true;
          }
          const changed = raiseCumulativeVisitorsMonotonic(clientHighest, shouldIncrement ? 1 : 0);
          if (changed) {
            broadcastToAll({
              type: 'CUMULATIVE_VISITORS_UPDATE',
              count: cumulativeVisitorsCount
            });
          } else {
            ws.send(JSON.stringify({
              type: 'CUMULATIVE_VISITORS_UPDATE',
              count: cumulativeVisitorsCount
            }));
          }
          break;
        }

        case 'SYNC_VISITORS_COUNT': {
          const incoming = Number(payload?.count) || BASE_VISITORS_COUNT;
          const changed = raiseCumulativeVisitorsMonotonic(incoming, 0);
          if (changed) {
            broadcastToAll({
              type: 'CUMULATIVE_VISITORS_UPDATE',
              count: cumulativeVisitorsCount
            });
          }
          break;
        }

        case 'APP_UPDATE_NOTICE': {
          if (!isSocketAdmin(ws)) { rejectUnauthorized(ws, 'ADMIN_ONLY'); break; }
          const { version, message, pushedBy } = payload || {};
          latestAppUpdateNotice = {
            version: String(version || `v${Date.now()}`),
            message: String(message || 'تم إصدار تحديث جديد للتطبيق بمميزات وتحسينات أسرع!'),
            pushedBy: String(pushedBy || 'الإدارة'),
            timestamp: Date.now()
          };
          broadcastToAll({
            type: 'APP_UPDATE_NOTICE',
            notice: latestAppUpdateNotice
          });
          break;
        }

        case 'TICTACTOE_SIGNAL': {
          const { targetUserId, signal } = payload || {};
          if (targetUserId && signal) {
            const delivered = sendToUser(targetUserId, {
              type: 'TICTACTOE_SIGNAL',
              signal
            });
            if (!delivered) {
              broadcastToAll({ type: 'TICTACTOE_SIGNAL', signal }, ws);
            }
          }
          break;
        }

        case 'LUDO_INVITE': {
          const { targetUserId, invite } = payload || {};
          const registeredSenderId = socketToUser.get(ws)?.userId || '';
          if (
            registeredSenderId &&
            targetUserId &&
            invite &&
            String(invite.hostId || invite.fromId || registeredSenderId) === registeredSenderId
          ) {
            // Ludo invitations are private: never fall back to a global broadcast.
            // Offline recipients receive the persisted invite through the database listener.
            sendToUser(String(targetUserId), {
              type: 'LUDO_INVITE',
              invite
            });
          }
          break;
        }

        case 'LUDO_ACCEPT': {
          const { hostId, accept } = payload || {};
          const registeredAccepterId = socketToUser.get(ws)?.userId || '';
          if (
            registeredAccepterId &&
            hostId &&
            accept &&
            String(accept.userId || accept.playerId || registeredAccepterId) === registeredAccepterId
          ) {
            // Acceptance is delivered only to the host, never to unrelated users.
            sendToUser(String(hostId), {
              type: 'LUDO_ACCEPT',
              accept
            });
          }
          break;
        }

        case 'LUDO_SYNC': {
          const { matchId, hostId, event, patch, targetUserIds } = payload || {};
          const registeredUserId = socketToUser.get(ws)?.userId || '';
          if (
            registeredUserId &&
            matchId &&
            event &&
            Array.isArray(targetUserIds) &&
            targetUserIds.length > 0 &&
            targetUserIds.length <= 8 &&
            targetUserIds.every((id: unknown) => typeof id === 'string' && id.length > 0)
          ) {
            const packet = {
              type: 'LUDO_SYNC',
              matchId,
              hostId: String(hostId || ''),
              event,
              patch: patch || null,
              timestamp: Date.now()
            };
            // Never leak game state globally when a recipient list is missing or offline.
            for (const uid of new Set(targetUserIds.map((id: string) => String(id)))) {
              if (uid !== registeredUserId) sendToUser(uid, packet);
            }
            // The sender receives its own state only if explicitly listed.
            if (targetUserIds.includes(registeredUserId)) sendToUser(registeredUserId, packet);
          }
          break;
        }

        case 'LIVE_AUDIO_RAISE_HAND': {
          const { roomId, userId, raised } = payload || {};
          if (roomId && userId) {
            const current = (globalThis as any).__liveAudioHands?.get(roomId) || new Set<string>();
            if (!(globalThis as any).__liveAudioHands) {
              (globalThis as any).__liveAudioHands = new Map<string, Set<string>>();
            }
            if (raised) current.add(userId);
            else current.delete(userId);
            (globalThis as any).__liveAudioHands.set(roomId, current);
            broadcastToRoom(roomId, {
              type: 'LIVE_AUDIO_STAGE_UPDATE',
              roomId,
              raisedHandUserIds: Array.from(current)
            });
          }
          break;
        }

        case 'LIVE_AUDIO_SPEAKERS_UPDATE': {
          const { roomId, speakers } = payload || {};
          if (roomId && Array.isArray(speakers)) {
            broadcastToRoom(roomId, {
              type: 'LIVE_AUDIO_SPEAKERS_UPDATE',
              roomId,
              speakers
            }, ws);
          }
          break;
        }

        case 'LIVE_AUDIO_SPEAKING': {
          const { roomId, userId, speaking } = payload || {};
          if (roomId && userId) {
            broadcastToRoom(roomId, {
              type: 'LIVE_AUDIO_SPEAKING',
              roomId,
              userId,
              speaking: Boolean(speaking)
            }, ws);
          }
          break;
        }

        case 'LIVE_AUDIO_SIGNAL': {
          const { roomId, targetUserId, signal } = payload || {};
          if (roomId && signal) {
            if (targetUserId) {
              const delivered = sendToUser(targetUserId, {
                type: 'LIVE_AUDIO_SIGNAL',
                roomId,
                signal
              });
              if (!delivered) {
                broadcastToRoom(roomId, {
                  type: 'LIVE_AUDIO_SIGNAL',
                  roomId,
                  signal
                }, ws);
              }
            } else {
              broadcastToRoom(roomId, {
                type: 'LIVE_AUDIO_SIGNAL',
                roomId,
                signal
              }, ws);
            }
          }
          break;
        }

        case 'ROOM_CLOSED': {
          if (!isSocketAdmin(ws)) { rejectUnauthorized(ws, 'ADMIN_ONLY'); break; }
          const { roomId, closedBy, reason } = payload || {};
          if (roomId) {
            roomOccupants.delete(roomId);
            broadcastToAll({
              type: 'ROOM_CLOSED',
              roomId,
              closedBy: closedBy || 'creator',
              reason: reason || 'تم إغلاق الغرفة بواسطة المضيف'
            });
          }
          break;
        }

        default:
          break;
      }
    } catch (err) {
      console.warn('[WebSocket] Error handling client message:', err);
    }
  });

  ws.on('close', () => {
    verifiedSocketUsers.delete(ws);
    pendingSocketAuth.delete(ws);
    const info = socketToUser.get(ws);
    if (info) {
      const { userId, roomId } = info;
      socketToUser.delete(ws);

      // A user may have several tabs/devices connected. Closing one socket must
      // not mark the account offline or remove its room presence while another
      // authenticated socket for the same user is still active.
      const remainingSockets: WebSocket[] = [];
      if (userId) {
        wss.clients.forEach((client) => {
          if (client !== ws && client.readyState === WebSocket.OPEN) {
            const clientInfo = socketToUser.get(client);
            if (clientInfo?.userId === userId) remainingSockets.push(client);
          }
        });
      }

      const remainingRoomSocket = roomId
        ? remainingSockets.find((client) => socketToUser.get(client)?.roomId === roomId)
        : undefined;

      if (userId && remainingSockets.length > 0) {
        const replacementSocket = remainingSockets[remainingSockets.length - 1];
        const existing = connectedUsers.get(userId);
        const replacementUser = existing?.user || usersStore.get(userId);
        if (replacementUser) {
          connectedUsers.set(userId, {
            ws: replacementSocket,
            user: replacementUser,
            lastSeen: Date.now()
          });
        }
      } else if (userId) {
        connectedUsers.delete(userId);
      }

      if (userId && !remainingRoomSocket) {
        typingUsersByRoom.forEach((typersMap, rId) => {
          const entry = typersMap.get(userId);
          if (entry) setRoomTypingState(rId, userId, entry.userName, false, ws);
        });
      }

      if (roomId && userId && !remainingRoomSocket) {
        const occMap = roomOccupants.get(roomId);
        if (occMap && occMap.has(userId)) {
          occMap.delete(userId);
          const list = Array.from(occMap.values());
          broadcastToRoom(roomId, {
            type: 'PRESENCE_UPDATE',
            roomId,
            count: list.length,
            users: list
          });
        }
      }

      if (userId && remainingSockets.length === 0) {
        lastAnnouncedJoinAt.delete(userId);
        const departedUser = usersStore.get(userId);
        broadcastToAll({
          type: 'GLOBAL_USER_LEFT',
          eventId: `leave_${Date.now()}_${userId}`,
          user: {
            id: userId,
            name: String(departedUser?.name || 'عضو شات مصر'),
            avatar: departedUser?.avatar || '',
            role: departedUser?.role || 'member',
            vipBadge: departedUser?.vipBadge || ''
          }
        });
        broadcastToAll({
          type: 'PRIVATE_TYPING_UPDATE',
          senderId: userId,
          senderName: '',
          targetUserId: '',
          isTyping: false,
        });
      }

      broadcastToAll({
        type: 'GLOBAL_PRESENCE_UPDATE',
        users: getGlobalOnlineUsers(),
        onlineCount: getGlobalOnlineUsers().length
      });
    }
    console.log('[WebSocket] Client disconnected. Total clients:', wss.clients.size);
  });
});

// REST API Endpoints
app.get('/api/auth/session', (req: Request, res: Response) => {
  const authHeader = req.headers.authorization || '';
  const hasToken = authHeader.startsWith('Bearer ') && authHeader.length > 10;
  res.json({
    ok: true,
    hasToken,
    timestamp: Date.now()
  });
});

app.get('/api/app-version', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.json({
    version: SERVER_BUILD_VERSION,
    timestamp: Date.now()
  });
});

app.post('/api/presence/offline', (req: Request, res: Response) => {
  try {
    let bodyObj: any = req.body;
    if (typeof bodyObj === 'string') {
      try {
        bodyObj = JSON.parse(bodyObj);
      } catch {
        bodyObj = {};
      }
    }
    const uid = typeof bodyObj?.userId === 'string' ? bodyObj.userId.trim() : '';
    const targetRoomId = typeof bodyObj?.roomId === 'string' ? bodyObj.roomId.trim() : '';
    if (uid) {
      let changed = false;
      if (connectedUsers.delete(uid)) changed = true;
      lastAnnouncedJoinAt.delete(uid);

      if (targetRoomId) {
        const occMap = roomOccupants.get(targetRoomId);
        if (occMap && occMap.has(uid)) {
          const occ = occMap.get(uid);
          setRoomTypingState(targetRoomId, uid, occ?.name || '', false);
          occMap.delete(uid);
          const list = Array.from(occMap.values());
          broadcastToRoom(targetRoomId, {
            type: 'PRESENCE_UPDATE',
            roomId: targetRoomId,
            count: list.length,
            users: list
          });
          changed = true;
        }
      } else {
        roomOccupants.forEach((occMap, rId) => {
          if (occMap.has(uid)) {
            const occ = occMap.get(uid);
            setRoomTypingState(rId, uid, occ?.name || '', false);
            occMap.delete(uid);
            const list = Array.from(occMap.values());
            broadcastToRoom(rId, {
              type: 'PRESENCE_UPDATE',
              roomId: rId,
              count: list.length,
              users: list
            });
            changed = true;
          }
        });
      }

      if (changed) {
        broadcastToAll({
          type: 'GLOBAL_PRESENCE_UPDATE',
          users: getGlobalOnlineUsers(),
          onlineCount: getGlobalOnlineUsers().length
        });
      }
    }
    res.json({ ok: true });
  } catch {
    res.json({ ok: false });
  }
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    version: SERVER_BUILD_VERSION,
    connectedClients: wss.clients.size,
    totalUsers: usersStore.size,
    activeRooms: messagesByRoom.size,
    pendingReports: userReportsStore.filter(r => r.status !== 'reviewed').length,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: Date.now()
  });
});

app.get('/api/admin/reports', requireHttpAdmin, (_req: Request, res: Response) => {
  res.json({ reports: userReportsStore });
});

app.get('/api/admin/direct-chats', requireHttpOwner, (_req: Request, res: Response) => {
  const threads: any[] = [];
  directMessagesByConv.forEach((msgs, convId) => {
    const active = msgs.filter(m => !isMessageExpired(m, DM_MESSAGE_TTL_MS));
    if (!active.length) return;
    const latest = active[active.length - 1];
    const participants = Array.from(
      new Set(
        active
          .flatMap((m) => [m.senderId, m.recipientId])
          .filter(Boolean)
      )
    );
    threads.push({
      chatId: convId,
      participants,
      lastMessage: latest.content || latest.text || 'رسالة خاصة',
      lastSenderId: latest.senderId,
      lastSenderName: latest.senderName,
      lastTimestamp: latest.timestamp || latest.createdAt || Date.now(),
      messages: active
    });
  });
  threads.sort((a, b) => (b.lastTimestamp || 0) - (a.lastTimestamp || 0));
  res.json({ threads });
});

app.get('/api/admin/direct-chats/:convId', requireHttpOwner, (req: Request, res: Response) => {
  const convId = req.params.convId;
  const msgs = (directMessagesByConv.get(convId) || []).filter(m => !isMessageExpired(m, DM_MESSAGE_TTL_MS));
  res.json({ convId, messages: msgs });
});

const handleGetRoomMessages = (req: Request, res: Response) => {
  const roomId = req.params.roomId;
  const rawHistory = messagesByRoom.get(roomId) || [];
  const history = rawHistory.filter(m => !isMessageExpired(m, PUBLIC_MESSAGE_TTL_MS));
  if (history.length !== rawHistory.length) messagesByRoom.set(roomId, history);
  res.json({ roomId, messages: history });
};
app.get('/api/messages/:roomId', handleGetRoomMessages);
app.get('/api/rooms/:roomId/messages', handleGetRoomMessages);

app.get('/api/presence/:roomId', (req: Request, res: Response) => {
  const roomId = req.params.roomId;
  const occupants = getRoomOccupantsList(roomId);
  res.json({ roomId, count: occupants.length, occupants });
});

app.get('/api/presence', (_req: Request, res: Response) => {
  res.json({ users: getGlobalOnlineUsers() });
});

app.get('/api/stats/visitors', (_req: Request, res: Response) => {
  res.json({ count: cumulativeVisitorsCount });
});

// ==========================================
// DURABLE REST API BACKING FOR 5 CORE FEATURES
// ==========================================
const FORUM_POSTS_FILE = path.resolve(__dirname, '.forum-posts.json');
const STORIES_FILE = path.resolve(__dirname, '.stories.json');
const FRIEND_REQS_FILE = path.resolve(__dirname, '.friend-requests.json');
const FRIENDS_MAP_FILE = path.resolve(__dirname, '.friends-map.json');
const NOTIFS_FILE = path.resolve(__dirname, '.user-notifications.json');
const DIRECT_CHATS_FILE = path.resolve(__dirname, '.direct-chats-store.json');
const FORUM_COMMENTS_FILE = path.resolve(__dirname, '.forum-comments.json');
const STORY_COMMENTS_FILE = path.resolve(__dirname, '.story-comments.json');
const ADMIN_TICKER_FILE = path.resolve(__dirname, '.admin-ticker.json');
const OWNER_BROADCAST_FILE = path.resolve(__dirname, '.owner-broadcast.json');
const CHAT_GAMES_FILE = path.resolve(__dirname, '.chat-games.json');

let forumPostsStoreMap: Map<string, any> = new Map();
let forumCommentsMap: Map<string, any[]> = new Map();
let storiesStoreMap: Map<string, any> = new Map();
let storyCommentsMap: Map<string, any[]> = new Map();
let friendRequestsStoreMap: Map<string, any> = new Map();
let friendsMapStore: Map<string, any[]> = new Map();
let notificationsStoreMap: Map<string, any[]> = new Map();
let chatGamesStoreMap: Map<string, any> = new Map();

function sendToUserAndFriends(ownerId: string, packet: any): void {
  if (!ownerId) return;
  sendToUser(ownerId, packet);
  const friends = friendsMapStore.get(ownerId) || [];
  const recipients = new Set<string>();
  friends.forEach((friend: any) => {
    const friendId = String(friend?.friendId || friend?.id || '');
    if (friendId && friendId !== ownerId) recipients.add(friendId);
  });
  recipients.forEach((friendId) => sendToUser(friendId, packet));
}

function sendToMatchPlayers(match: any, packet: any): void {
  const players = Array.isArray(match?.players) ? match.players : [];
  const recipients = new Set<string>(players.map((id: any) => String(id || '')).filter(Boolean));
  if (match?.hostId) recipients.add(String(match.hostId));
  recipients.forEach((uid) => sendToUser(uid, packet));
}

try {
  if (fs.existsSync(FORUM_POSTS_FILE)) {
    const raw = fs.readFileSync(FORUM_POSTS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      parsed.forEach(p => { if (p?.id && !isMessageExpired(p, FORUM_POST_TTL_MS)) forumPostsStoreMap.set(p.id, p); });
    }
  }
} catch {}

try {
  if (fs.existsSync(FORUM_COMMENTS_FILE)) {
    const raw = fs.readFileSync(FORUM_COMMENTS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([postId, list]) => {
        if (Array.isArray(list)) forumCommentsMap.set(postId, list);
      });
    }
  }
} catch {}

try {
  if (fs.existsSync(STORIES_FILE)) {
    const raw = fs.readFileSync(STORIES_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      parsed.forEach(s => { if (s?.id && !isMessageExpired(s, STORY_TTL_MS)) storiesStoreMap.set(s.id, s); });
    }
  }
} catch {}

try {
  if (fs.existsSync(STORY_COMMENTS_FILE)) {
    const raw = fs.readFileSync(STORY_COMMENTS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([storyId, list]) => {
        if (Array.isArray(list)) storyCommentsMap.set(storyId, list);
      });
    }
  }
} catch {}

try {
  if (fs.existsSync(FRIEND_REQS_FILE)) {
    const raw = fs.readFileSync(FRIEND_REQS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      parsed.forEach(r => { if (r?.id) friendRequestsStoreMap.set(r.id, r); });
    }
  }
} catch {}

try {
  if (fs.existsSync(FRIENDS_MAP_FILE)) {
    const raw = fs.readFileSync(FRIENDS_MAP_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([uid, list]) => {
        if (Array.isArray(list)) friendsMapStore.set(uid, list);
      });
    }
  }
} catch {}

try {
  if (fs.existsSync(NOTIFS_FILE)) {
    const raw = fs.readFileSync(NOTIFS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([uid, list]) => {
        if (Array.isArray(list)) notificationsStoreMap.set(uid, list);
      });
    }
  }
} catch {}

try {
  if (fs.existsSync(DIRECT_CHATS_FILE)) {
    const raw = fs.readFileSync(DIRECT_CHATS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([convId, list]) => {
        if (Array.isArray(list)) {
          const valid = list.filter((m: any) => !isMessageExpired(m, DM_MESSAGE_TTL_MS));
          if (valid.length > 0) directMessagesByConv.set(convId, valid);
        }
      });
    }
  }
} catch {}

try {
  if (fs.existsSync(ADMIN_TICKER_FILE)) {
    const raw = fs.readFileSync(ADMIN_TICKER_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (isAdminTickerActive(parsed?.current, Date.now())) {
      currentAdminTicker = parsed.current;
    }
    if (Array.isArray(parsed?.queue)) {
      parsed.queue.forEach((item: any) => {
        if (item?.id && isAdminTickerActive(item, Date.now())) adminTickerOfflineQueue.push(item);
      });
    }
  }
} catch {}

try {
  if (fs.existsSync(OWNER_BROADCAST_FILE)) {
    const raw = fs.readFileSync(OWNER_BROADCAST_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.active !== false && parsed.message) {
      currentOwnerBroadcast = parsed;
    }
  }
} catch {}

try {
  if (fs.existsSync(CHAT_GAMES_FILE)) {
    const raw = fs.readFileSync(CHAT_GAMES_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([scopeId, st]) => {
        if (st && typeof st === 'object') chatGamesStoreMap.set(scopeId, st);
      });
    }
  }
} catch {}

function persistForumPosts() {
  try {
    fs.writeFileSync(FORUM_POSTS_FILE, JSON.stringify(Array.from(forumPostsStoreMap.values()), null, 2), 'utf-8');
  } catch {}
}

function persistForumComments() {
  try {
    fs.writeFileSync(FORUM_COMMENTS_FILE, JSON.stringify(Object.fromEntries(forumCommentsMap), null, 2), 'utf-8');
  } catch {}
}

function persistStories() {
  try {
    fs.writeFileSync(STORIES_FILE, JSON.stringify(Array.from(storiesStoreMap.values()), null, 2), 'utf-8');
  } catch {}
}

function persistStoryComments() {
  try {
    fs.writeFileSync(STORY_COMMENTS_FILE, JSON.stringify(Object.fromEntries(storyCommentsMap), null, 2), 'utf-8');
  } catch {}
}

function persistFriendRequests() {
  try {
    fs.writeFileSync(FRIEND_REQS_FILE, JSON.stringify(Array.from(friendRequestsStoreMap.values()), null, 2), 'utf-8');
  } catch {}
}

function persistFriendsMap() {
  try {
    fs.writeFileSync(FRIENDS_MAP_FILE, JSON.stringify(Object.fromEntries(friendsMapStore), null, 2), 'utf-8');
  } catch {}
}

function persistNotifications() {
  try {
    fs.writeFileSync(NOTIFS_FILE, JSON.stringify(Object.fromEntries(notificationsStoreMap), null, 2), 'utf-8');
  } catch {}
}

function persistDirectChats() {
  try {
    fs.writeFileSync(DIRECT_CHATS_FILE, JSON.stringify(Object.fromEntries(directMessagesByConv), null, 2), 'utf-8');
  } catch {}
}

function persistAdminTicker() {
  try {
    fs.writeFileSync(
      ADMIN_TICKER_FILE,
      JSON.stringify({ current: currentAdminTicker, queue: adminTickerOfflineQueue.slice(-12) }, null, 2),
      'utf-8'
    );
  } catch {}
}

function persistOwnerBroadcast() {
  try {
    fs.writeFileSync(
      OWNER_BROADCAST_FILE,
      JSON.stringify(currentOwnerBroadcast, null, 2),
      'utf-8'
    );
  } catch {}
}

const WHATSAPP_GROUPS_FILE = path.resolve(__dirname, '.whatsapp-groups.json');
const WHATSAPP_GROUP_MSGS_FILE = path.resolve(__dirname, '.whatsapp-group-messages.json');

let whatsappGroupsMap: Map<string, any> = new Map();
let whatsappGroupMsgsMap: Map<string, any[]> = new Map();

try {
  if (fs.existsSync(WHATSAPP_GROUPS_FILE)) {
    const raw = fs.readFileSync(WHATSAPP_GROUPS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      parsed.forEach((g: any) => { if (g?.id) whatsappGroupsMap.set(g.id, g); });
    }
  }
} catch {}

try {
  if (fs.existsSync(WHATSAPP_GROUP_MSGS_FILE)) {
    const raw = fs.readFileSync(WHATSAPP_GROUP_MSGS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([gId, list]) => {
        if (Array.isArray(list)) whatsappGroupMsgsMap.set(gId, list);
      });
    }
  }
} catch {}

function persistWhatsAppGroups() {
  try {
    fs.writeFileSync(WHATSAPP_GROUPS_FILE, JSON.stringify(Array.from(whatsappGroupsMap.values()), null, 2), 'utf-8');
  } catch {}
}

function persistWhatsAppGroupMsgs() {
  try {
    fs.writeFileSync(WHATSAPP_GROUP_MSGS_FILE, JSON.stringify(Object.fromEntries(whatsappGroupMsgsMap), null, 2), 'utf-8');
  } catch {}
}

function persistChatGames() {
  try {
    fs.writeFileSync(CHAT_GAMES_FILE, JSON.stringify(Object.fromEntries(chatGamesStoreMap), null, 2), 'utf-8');
  } catch {}
}

// Helper functions for Direct Messages plaintext preservation, Mutual Friends, and Ludo Matchmaking
function isCipherPayloadString(val: unknown): boolean {
  return (
    typeof val === 'string' &&
    (val.startsWith('enc:v1:') || val.startsWith('ENC:') || val === '🔒 جاري فك التشفير...')
  );
}

function upsertDirectMessageInStore(convId: string, incomingMsg: any, plainMsg?: any): any {
  const preferredBase = plainMsg && typeof plainMsg === 'object' ? { ...incomingMsg, ...plainMsg } : { ...incomingMsg };
  const enriched = {
    ...preferredBase,
    expiresAt: preferredBase.expiresAt || ((preferredBase.timestamp || Date.now()) + DM_MESSAGE_TTL_MS),
  };
  if (!convId) return enriched;
  const convList = (directMessagesByConv.get(convId) || []).filter(m => !isMessageExpired(m, DM_MESSAGE_TTL_MS));
  const existingIdx = convList.findIndex(m => m.id === enriched.id);
  if (existingIdx >= 0) {
    const prev = convList[existingIdx];
    const prevContent = prev.content || prev.text || '';
    const nextContent = enriched.content || enriched.text || '';
    const merged = { ...prev, ...enriched };
    // Never overwrite existing plaintext with ciphertext
    if (prevContent && !isCipherPayloadString(prevContent) && isCipherPayloadString(nextContent)) {
      merged.content = prev.content || prevContent;
      merged.text = prev.text || prevContent;
    }
    convList[existingIdx] = merged;
    directMessagesByConv.set(convId, convList);
    persistDirectChats();
    return merged;
  }
  convList.push(enriched);
  if (convList.length > 150) convList.shift();
  directMessagesByConv.set(convId, convList);
  persistDirectChats();
  return enriched;
}

function applyMutualFriendAccept(
  requestId: string,
  userId: string,
  friendId: string,
  friendData?: any,
  currentUserData?: any
) {
  // Delete any matching pending requests between userId & friendId so they never linger after acceptance
  const candidateIds = new Set<string>(
    [requestId, `freq_${friendId}_${userId}`, `freq_${userId}_${friendId}`].filter(Boolean)
  );
  Array.from(friendRequestsStoreMap.entries()).forEach(([key, reqItem]: [string, any]) => {
    const f = reqItem?.fromUid || reqItem?.fromId || reqItem?.senderId;
    const t = reqItem?.toUid || reqItem?.toId || reqItem?.receiverId;
    if (
      candidateIds.has(key) ||
      (f === friendId && t === userId) ||
      (f === userId && t === friendId)
    ) {
      friendRequestsStoreMap.delete(key);
    }
  });
  persistFriendRequests();

  const now = Date.now();
  const buildEntry = (uid: string, rawData: any) => {
    const stored = usersStore.get(uid);
    return {
      id: uid,
      friendId: uid,
      name: rawData?.name || stored?.name || 'عضو شات مصر',
      avatar: rawData?.avatar || stored?.avatar || '',
      role: rawData?.role || stored?.role || 'member',
      vipBadge: rawData?.vipBadge || stored?.vipBadge || '',
      addedAt: Number(rawData?.addedAt) || now,
    };
  };

  if (userId && friendId && userId !== friendId) {
    const friendEntryForUser = buildEntry(friendId, friendData);
    const userEntryForPeer = buildEntry(userId, currentUserData);

    const userFriends = (friendsMapStore.get(userId) || []).filter((f: any) => (f.friendId || f.id) !== friendId);
    userFriends.push(friendEntryForUser);
    friendsMapStore.set(userId, userFriends);

    const peerFriends = (friendsMapStore.get(friendId) || []).filter((f: any) => (f.friendId || f.id) !== userId);
    peerFriends.push(userEntryForPeer);
    friendsMapStore.set(friendId, peerFriends);

    persistFriendsMap();

    const userPacket = { type: 'FRIENDS_LIST_UPDATED', userId, friends: userFriends, friendId };
    const peerPacket = { type: 'FRIENDS_LIST_UPDATED', userId: friendId, friends: peerFriends, friendId: userId };
    const acceptForUser = {
      type: 'FRIEND_ACCEPTED',
      requestId,
      userId,
      friendId,
      friendName: friendEntryForUser.name,
      friendAvatar: friendEntryForUser.avatar,
    };
    const acceptForPeer = {
      type: 'FRIEND_ACCEPTED',
      requestId,
      userId: friendId,
      friendId: userId,
      friendName: userEntryForPeer.name,
      friendAvatar: userEntryForPeer.avatar,
    };

    sendToUser(userId, userPacket);
    sendToUser(friendId, peerPacket);
    sendToUser(userId, acceptForUser);
    sendToUser(friendId, acceptForPeer);
    broadcastToAll(userPacket);
    broadcastToAll(peerPacket);
    broadcastToAll(acceptForPeer);
  }

  const resolvedPacket = { type: 'FRIEND_REQUEST_RESOLVED', requestId, status: 'accepted', userId, friendId };
  if (userId) sendToUser(userId, resolvedPacket);
  if (friendId) sendToUser(friendId, resolvedPacket);
}

function applyMutualFriendRemove(userId: string, friendId: string) {
  if (!userId || !friendId) return;
  const userList = (friendsMapStore.get(userId) || []).filter((f: any) => (f.friendId || f.id) !== friendId);
  friendsMapStore.set(userId, userList);

  const peerList = (friendsMapStore.get(friendId) || []).filter((f: any) => (f.friendId || f.id) !== userId);
  friendsMapStore.set(friendId, peerList);
  persistFriendsMap();

  Array.from(friendRequestsStoreMap.entries()).forEach(([key, reqItem]: [string, any]) => {
    const f = reqItem?.fromUid || reqItem?.fromId || reqItem?.senderId;
    const t = reqItem?.toUid || reqItem?.toId || reqItem?.receiverId;
    if ((f === friendId && t === userId) || (f === userId && t === friendId)) {
      friendRequestsStoreMap.delete(key);
    }
  });
  persistFriendRequests();

  const remA = { type: 'FRIEND_REMOVED', userId, friendId };
  const remB = { type: 'FRIEND_REMOVED', userId: friendId, friendId: userId };
  const updA = { type: 'FRIENDS_LIST_UPDATED', userId, friends: userList, removedFriendId: friendId };
  const updB = { type: 'FRIENDS_LIST_UPDATED', userId: friendId, friends: peerList, removedFriendId: userId };

  sendToUser(userId, remA);
  sendToUser(userId, updA);
  sendToUser(friendId, remB);
  sendToUser(friendId, updB);
}

function notifyGroupMembers(memberIds: string[], packet: any) {
  const notified = new Set<string>();
  memberIds.forEach((uid) => {
    if (uid && !notified.has(uid)) {
      notified.add(uid);
      sendToUser(uid, packet);
    }
  });
  broadcastToAll(packet);
}

// Ludo Random Matchmaking Queue & Authoritative Matches Store
const ludoQueueMap: Map<string, any> = new Map();
const ludoMatchesMap: Map<string, any> = new Map();
const LUDO_QUEUE_TTL_MS = 90000;

function pruneLudoQueue(): boolean {
  const now = Date.now();
  let changed = false;
  ludoQueueMap.forEach((entry, uid) => {
    const updatedAt = Number(entry?.updatedAt || entry?.joinedAt || 0);
    if (!updatedAt || now - updatedAt > LUDO_QUEUE_TTL_MS) {
      ludoQueueMap.delete(uid);
      changed = true;
    }
  });
  return changed;
}

function getActiveLudoQueue(): any[] {
  pruneLudoQueue();
  return Array.from(ludoQueueMap.values()).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
}

function applyDotPatch(target: any, patch: Record<string, any>): any {
  const clone = JSON.parse(JSON.stringify(target || {}));
  Object.entries(patch || {}).forEach(([k, v]) => {
    if (!k.includes('.')) {
      clone[k] = v;
      return;
    }
    const parts = k.split('.');
    let cursor = clone;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      if (!cursor[seg] || typeof cursor[seg] !== 'object') {
        cursor[seg] = /^\d+$/.test(parts[i + 1]) ? [] : {};
      }
      cursor = cursor[seg];
    }
    cursor[parts[parts.length - 1]] = v;
  });
  return clone;
}

setInterval(() => {
  if (pruneLudoQueue()) {
    broadcastToAll({ type: 'LUDO_QUEUE_UPDATED', entries: getActiveLudoQueue() });
  }
  const now = Date.now();
  ludoMatchesMap.forEach((match, key) => {
    if (now - Number(match?.updatedAt || match?.createdAt || now) > 2 * 60 * 60 * 1000) {
      ludoMatchesMap.delete(key);
    }
  });
}, 15000);

// Owner Moderation & Ludo Coins Endpoints (prevents external Cloud Function Failed-to-fetch)
app.post('/api/owner/moderation', requireHttpOwner, (req: Request, res: Response) => {
  const { targetUserId, action, payload } = req.body || {};
  if (!targetUserId || !action) {
    return res.status(400).json({ success: false, error: 'بيانات الإجراء غير مكتملة' });
  }
  const updates: Record<string, any> = { updatedAt: Date.now() };
  if (action === 'set_role') {
    if (payload?.role !== undefined) {
      const requestedRole = String(payload.role);
      if (requestedRole === 'super_admin' || requestedRole === 'owner') {
        return res.status(400).json({ success: false, error: 'رتبة غير صالحة' });
      }
      updates.role = requestedRole;
    }
    if (payload?.vipBadge !== undefined) updates.vipBadge = payload.vipBadge;
    if (payload?.vipExpiresAt !== undefined) updates.vipExpiresAt = payload.vipExpiresAt;
    if (payload?.vipDurationDays !== undefined) updates.vipDurationDays = payload.vipDurationDays;
  } else if (action === 'set_ban') {
    updates.isBanned = Boolean(payload?.isBanned);
    const durH = Number(payload?.durationHours) || 0;
    updates.bannedUntil = payload?.bannedUntil ?? (updates.isBanned && durH > 0 ? Date.now() + durH * 3600000 : null);
    updates.banReason = payload?.banReason || '';
  } else if (action === 'set_mute') {
    updates.isMuted = Boolean(payload?.isMuted);
  } else if (action === 'set_verified') {
    updates.verified = Boolean(payload?.verified);
  } else if (action === 'adjust_coins') {
    const prev = usersStore.get(targetUserId);
    const prevCoins = Number(prev?.coins) || 0;
    if (typeof payload?.delta === 'number' && !Number.isNaN(payload.delta)) {
      updates.coins = Math.max(0, prevCoins + Math.round(payload.delta));
    } else {
      const amt = Math.max(0, Math.floor(Number(payload?.amount) || 0));
      if (payload?.mode === 'add') updates.coins = prevCoins + amt;
      else if (payload?.mode === 'deduct') updates.coins = Math.max(0, prevCoins - amt);
      else updates.coins = amt;
    }
  }
  const existing = usersStore.get(targetUserId) || {
    id: targetUserId,
    name: 'عضو',
    username: 'member',
    avatar: '',
    role: 'member',
    vipBadge: '',
    coins: 0,
    earningsEgp: 0,
    badges: [],
  };
  usersStore.set(targetUserId, { ...existing, ...updates });
  roomOccupants.forEach((occMap, rId) => {
    const occ = occMap.get(targetUserId);
    if (occ) {
      Object.assign(occ, updates);
      broadcastToRoom(rId, {
        type: 'PRESENCE_UPDATE',
        roomId: rId,
        count: occMap.size,
        users: Array.from(occMap.values()),
      });
    }
  });
  broadcastToAll({ type: 'ADMIN_EVENT', targetUserId, updates });
  return res.json({
    success: true,
    auditLogId: `srv_audit_${Date.now()}`,
    updates,
  });
});

app.post('/api/ludo/award-coins', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const { matchId } = req.body || {};
  if (!matchId) return res.status(400).json({ success: false, error: 'معرف المباراة مطلوب' });
  const matchEntry = Array.from(ludoMatchesMap.entries()).find(([, value]) => String(value?.id || '') === String(matchId));
  if (!matchEntry) return res.status(404).json({ success: false, error: 'المباراة غير موجودة' });
  const [matchKey, match] = matchEntry;
  const winnerSeat = Array.isArray(match.seats) ? match.seats.find((seat: any) => seat?.color === match.winnerColor && seat?.playerType === 'human') : null;
  const winnerId = String(winnerSeat?.userId || '');
  if (match.status !== 'finished' || !winnerId || winnerId !== identity.uid) {
    return res.status(403).json({ success: false, error: 'المكافأة متاحة للفائز الموثق فقط' });
  }
  if (match.coinsAwarded === true) {
    return res.json({ success: true, alreadyAwarded: true, awardedCoins: Number(match.coinsAwardedAmount) || 150 });
  }
  const amount = 150;
  const user = usersStore.get(identity.uid) || { id: identity.uid, name: 'عضو', role: 'member', coins: 0 };
  const nextCoins = Math.max(0, Number(user.coins) || 0) + amount;
  usersStore.set(identity.uid, { ...user, coins: nextCoins });
  const updatedMatch = { ...match, coinsAwarded: true, coinsAwardedAmount: amount, updatedAt: Date.now() };
  ludoMatchesMap.set(matchKey, updatedMatch);
  sendToUser(identity.uid, { type: 'ADMIN_EVENT', targetUserId: identity.uid, updates: { coins: nextCoins } });
  return res.json({ success: true, alreadyAwarded: false, awardedCoins: amount, nextCoins });
});

// Admin News Ticker Endpoints
app.get('/api/admin/ticker', (_req: Request, res: Response) => {
  const now = Date.now();
  if (currentAdminTicker && !isAdminTickerActive(currentAdminTicker, now)) {
    currentAdminTicker = null;
    persistAdminTicker();
  }
  res.json({ ok: true, ticker: currentAdminTicker });
});

app.post('/api/admin/ticker', requireHttpAdmin, (req: Request, res: Response) => {
  const body = req.body || {};
  const src = body.ticker && typeof body.ticker === 'object' ? body.ticker : body;
  const cleanText = String(src.text || '').trim().slice(0, 300);
  if (!cleanText) {
    return res.status(400).json({ ok: false, error: 'يرجى كتابة نص الشريط الإخباري' });
  }
  const now = Date.now();
  const rawCategory = src.category;
  const normalizedCategory: AdminTickerState['category'] =
    rawCategory === 'alert' || rawCategory === 'promotion' || rawCategory === 'announcement' || rawCategory === 'promo'
      ? rawCategory
      : 'announcement';

  let resolvedExpiresAt: number | null = null;
  if (src.expiresAt === null) {
    resolvedExpiresAt = null;
  } else if (typeof src.expiresAt === 'number' && src.expiresAt > 0) {
    resolvedExpiresAt = src.expiresAt;
  } else if (src.durationMinutes === 0) {
    resolvedExpiresAt = null;
  } else {
    const mins = Math.max(1, Math.min(10080, Number(src.durationMinutes) || 60));
    resolvedExpiresAt = now + mins * 60 * 1000;
  }

  const author = String(src.senderName || src.createdBy || 'الإدارة');
  const ticker: AdminTickerState = {
    id: String(src.id || `tkr_${now}_${Math.random().toString(36).slice(2, 6)}`),
    text: cleanText,
    category: normalizedCategory,
    active: true,
    createdAt: Number(src.createdAt) || now,
    expiresAt: resolvedExpiresAt,
    createdBy: author,
    senderName: author,
  };
  currentAdminTicker = ticker;
  adminTickerOfflineQueue.push(ticker);
  if (adminTickerOfflineQueue.length > 12) adminTickerOfflineQueue.shift();
  persistAdminTicker();
  broadcastToAll({ type: 'ADMIN_TICKER_UPDATED', ticker });
  res.json({ ok: true, ticker });
});

app.delete('/api/admin/ticker', requireHttpAdmin, (_req: Request, res: Response) => {
  currentAdminTicker = null;
  persistAdminTicker();
  broadcastToAll({ type: 'ADMIN_TICKER_UPDATED', ticker: null });
  res.json({ ok: true });
});

// Owner Broadcast Endpoints
app.get('/api/admin/broadcast', (_req: Request, res: Response) => {
  res.json({ ok: true, broadcast: currentOwnerBroadcast });
});

app.post('/api/admin/broadcast', requireHttpOwner, (req: Request, res: Response) => {
  const src = req.body?.broadcast && typeof req.body.broadcast === 'object' ? req.body.broadcast : req.body;
  const cleanMessage = String(src?.message || '').trim().slice(0, 1000);
  if (!cleanMessage) {
    return res.status(400).json({ ok: false, error: 'يرجى كتابة نص الإعلان' });
  }
  const now = Date.now();
  const broadcast: OwnerBroadcastState = {
    id: String(src?.id || `bcast_${now}`),
    message: cleanMessage,
    senderId: String(src?.senderId || ''),
    senderName: String(src?.senderName || 'الإدارة'),
    timestamp: Number(src?.timestamp) || now,
    active: true,
  };
  currentOwnerBroadcast = broadcast;
  persistOwnerBroadcast();
  broadcastToAll({ type: 'OWNER_BROADCAST_UPDATED', broadcast });
  res.json({ ok: true, broadcast });
});

app.delete('/api/admin/broadcast', requireHttpOwner, (_req: Request, res: Response) => {
  currentOwnerBroadcast = null;
  persistOwnerBroadcast();
  broadcastToAll({ type: 'OWNER_BROADCAST_UPDATED', broadcast: null });
  res.json({ ok: true });
});

// Chat Games (Truth or Dare / Would You Rather) Fallback Persistence
app.get('/api/chat-games/:scopeId', (req: Request, res: Response) => {
  const scopeId = req.params.scopeId;
  res.json({ ok: true, state: chatGamesStoreMap.get(scopeId) || null });
});

app.post('/api/chat-games/:scopeId', (req: Request, res: Response) => {
  const scopeId = req.params.scopeId;
  const state = req.body?.state || req.body;
  if (!scopeId || !state) {
    return res.status(400).json({ ok: false });
  }
  chatGamesStoreMap.set(scopeId, state);
  persistChatGames();
  broadcastToAll({ type: 'CHAT_GAME_UPDATED', scopeId, state });
  res.json({ ok: true, state });
});

// 1. Public Chat Post Message
app.post('/api/messages/:roomId', (req: Request, res: Response) => {
  const roomId = req.params.roomId;
  const message = req.body?.message || req.body;
  if (!roomId || !message) {
    return res.status(400).json({ ok: false, error: 'Invalid roomId or message' });
  }
  let roomMsgs = messagesByRoom.get(roomId);
  if (!roomMsgs) {
    roomMsgs = [];
    messagesByRoom.set(roomId, roomMsgs);
  }
  const completeMsg: ChatMessage = {
    id: message.id || `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    roomId,
    senderId: message.senderId,
    senderName: message.senderName,
    senderAvatar: message.senderAvatar,
    senderRole: message.senderRole,
    senderVipBadge: message.senderVipBadge,
    badges: message.badges || [],
    type: message.type || 'text',
    isPrivate: !!message.isPrivate,
    recipientId: message.recipientId,
    content: message.content || message.text || '',
    text: message.text || message.content || '',
    gift: message.gift,
    replyTo: message.replyTo,
    audioDuration: message.audioDuration,
    audioUrl: message.audioUrl,
    voiceUrl: message.voiceUrl,
    mediaUrl: message.mediaUrl,
    mediaType: message.mediaType,
    stickerId: message.stickerId,
    stickerEmoji: message.stickerEmoji,
    stickerLabel: message.stickerLabel,
    stickerAnimation: message.stickerAnimation,
    reactions: message.reactions || {},
    userReactions: message.userReactions || {},
    reactionUsers: message.reactionUsers || {},
    expiresAt: message.expiresAt || ((message.createdAt || Date.now()) + PUBLIC_MESSAGE_TTL_MS),
    createdAt: message.createdAt || Date.now(),
    timestamp: message.timestamp || Date.now(),
    status: message.status || 'read'
  };
  if (!roomMsgs.some(m => m.id === completeMsg.id)) {
    roomMsgs.push(completeMsg);
  }
  if (roomMsgs.length > 250) roomMsgs.shift();

  broadcastToRoom(roomId, {
    type: 'NEW_MESSAGE',
    roomId,
    message: completeMsg
  });

  res.json({ ok: true, message: completeMsg });
});

// 2. Direct Messages APIs
app.get('/api/direct-chats/user/:userId', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const userId = req.params.userId;
  if (identity.uid !== userId) return res.status(403).json({ ok: false, error: 'FORBIDDEN' });
  const recentMap: Record<string, any> = {};
  const chats: any[] = [];
  directMessagesByConv.forEach((msgs, convId) => {
    const active = msgs.filter(m => !isMessageExpired(m, DM_MESSAGE_TTL_MS));
    if (active.length !== msgs.length) directMessagesByConv.set(convId, active);
    const convHasUser = convId.startsWith(`${userId}_`) || convId.endsWith(`_${userId}`);
    const belongs =
      convHasUser ||
      active.some((m) => m.senderId === userId || m.recipientId === userId || m.receiverId === userId);
    if (!belongs || active.length === 0) return;
    const latest = active[active.length - 1];
    recentMap[convId] = latest;
    const isPeerSender = latest.senderId !== userId;
    const extractedPeer = convId.startsWith(`${userId}_`)
      ? convId.slice(userId.length + 1)
      : convId.endsWith(`_${userId}`)
      ? convId.slice(0, convId.length - userId.length - 1)
      : '';
    const peerId = isPeerSender
      ? latest.senderId
      : latest.recipientId || latest.receiverId || extractedPeer || '';
    if (peerId && peerId !== 'null' && peerId !== 'usr' && peerId !== userId) {
      const canonChatId = [userId, peerId].sort().join('_');
      chats.push({
        chatId: canonChatId,
        peerId,
        peerName: isPeerSender ? latest.senderName || 'عضو شات مصر' : latest.recipientName || 'عضو شات مصر',
        peerAvatar: isPeerSender ? latest.senderAvatar || '' : latest.recipientAvatar || '',
        lastMessage: latest.content || latest.text || 'رسالة خاصة',
        lastMessageId: latest.id,
        lastSenderId: latest.senderId,
        lastSenderName: latest.senderName,
        lastTimestamp: latest.timestamp || latest.createdAt || Date.now(),
        unreadCount: 0,
      });
    }
  });
  chats.sort((a, b) => (b.lastTimestamp || 0) - (a.lastTimestamp || 0));
  res.json({ ok: true, recentChats: recentMap, chats });
});

app.get('/api/direct-chats/messages/:convId', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const convId = req.params.convId;
  if (!convId.split('_').includes(identity.uid)) return res.status(403).json({ ok: false, error: 'FORBIDDEN' });
  const msgs = (directMessagesByConv.get(convId) || []).filter(m =>
    !isMessageExpired(m, DM_MESSAGE_TTL_MS) &&
    (m.senderId === identity.uid || m.recipientId === identity.uid || m.receiverId === identity.uid)
  );
  res.json({ ok: true, convId, messages: msgs });
});

app.post('/api/direct-chats/send', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const { convId, message, plainMessage } = req.body || {};
  const senderId = String(message?.senderId || '');
  const requestedTargetId = String(message?.recipientId || message?.receiverId || '');
  if (!convId || !message || !senderId || !requestedTargetId || senderId !== identity.uid ||
      !convId.split('_').includes(senderId) || !convId.split('_').includes(requestedTargetId) || senderId === requestedTargetId) {
    return res.status(403).json({ ok: false, error: 'DIRECT_MESSAGE_IDENTITY_MISMATCH' });
  }
  const enriched = upsertDirectMessageInStore(convId, message, plainMessage);
  const targetId = enriched.recipientId || message.recipientId;
  if (targetId) {
    sendToUser(targetId, { type: 'NEW_DIRECT_MESSAGE', convId, message: enriched });
  }
  if (enriched.senderId || message.senderId) {
    sendToUser(enriched.senderId || message.senderId, { type: 'NEW_DIRECT_MESSAGE', convId, message: enriched });
  }
  // Keep private chat payloads scoped to the sender and recipient only.
  if (targetId) sendToUser(String(targetId), { type: 'DIRECT_CHATS_UPDATED', convId, message: enriched });
  if (enriched.senderId || message.senderId) sendToUser(String(enriched.senderId || message.senderId), { type: 'DIRECT_CHATS_UPDATED', convId, message: enriched });
  res.json({ ok: true, message: enriched });
});

// 3. Friend Requests & Friends APIs
app.get('/api/friend-requests/:userId', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const userId = req.params.userId;
  if (identity.uid !== userId) return res.status(403).json({ ok: false, error: 'FORBIDDEN' });
  const reqs = Array.from(friendRequestsStoreMap.values())
    .filter((r: any) => (r.toUid === userId || r.toId === userId || r.receiverId === userId) && r.status === 'pending')
    .sort((a: any, b: any) => (b.timestamp || b.createdAtMs || b.createdAt || 0) - (a.timestamp || a.createdAtMs || a.createdAt || 0));
  res.json({ ok: true, requests: reqs });
});

app.post('/api/friend-requests/send', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const rawReq = req.body?.request || req.body;
  const fromId = String(rawReq?.fromUid || rawReq?.fromId || rawReq?.senderId || '');
  const toId = String(rawReq?.toUid || rawReq?.toId || rawReq?.receiverId || '');
  if (!fromId || !toId || fromId !== identity.uid || fromId === toId) {
    return res.status(403).json({ ok: false, error: 'FRIEND_REQUEST_IDENTITY_MISMATCH' });
  }
  const reqId = `freq_${fromId}_${toId}`;
  const existing = friendRequestsStoreMap.get(reqId);
  if (existing?.status === 'pending') {
    return res.json({ ok: true, request: existing, duplicate: true });
  }
  const fromName = String(rawReq.fromName || rawReq.senderName || 'عضو شات مصر');
  const fromPhoto = String(rawReq.fromPhoto || rawReq.fromAvatar || rawReq.senderAvatar || '');
  const ts = Date.now();
  const reqData = {
    id: reqId, fromUid: fromId, fromId, senderId: fromId,
    fromName, senderName: fromName, fromPhoto, fromAvatar: fromPhoto, senderAvatar: fromPhoto,
    toUid: toId, toId, receiverId: toId, status: 'pending',
    createdAtMs: ts, createdAt: ts, timestamp: ts,
  };
  friendRequestsStoreMap.set(reqId, reqData);
  persistFriendRequests();
  sendToUser(toId, { type: 'NEW_FRIEND_REQUEST', request: reqData });
  sendToUser(fromId, { type: 'FRIEND_REQUEST_SENT', request: reqData });
  res.json({ ok: true, request: reqData });
});

app.post('/api/friend-requests/respond', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const { requestId, status, friendData, currentUserData } = req.body || {};
  const existingReq = requestId ? friendRequestsStoreMap.get(String(requestId)) : null;
  if (!existingReq || existingReq.status !== 'pending') {
    return res.status(409).json({ ok: false, error: 'FRIEND_REQUEST_ALREADY_RESOLVED_OR_MISSING' });
  }
  const resolvedFriendId = String(existingReq.fromUid || existingReq.fromId || existingReq.senderId || '');
  const resolvedUserId = String(existingReq.toUid || existingReq.toId || existingReq.receiverId || '');
  if (!['accepted', 'declined', 'rejected'].includes(String(status))) {
    return res.status(400).json({ ok: false, error: 'INVALID_FRIEND_REQUEST_STATUS' });
  }
  if (!resolvedUserId || identity.uid !== resolvedUserId || !resolvedFriendId) {
    return res.status(403).json({ ok: false, error: 'ONLY_RECIPIENT_CAN_RESPOND' });
  }
  existingReq.status = status;
  existingReq.respondedAt = Date.now();
  existingReq.updatedAt = existingReq.respondedAt;
  friendRequestsStoreMap.set(String(requestId), existingReq);
  persistFriendRequests();
  if (status === 'accepted') {
    applyMutualFriendAccept(String(requestId), resolvedUserId, resolvedFriendId, friendData, currentUserData);
  } else {
    const packet = { type: 'FRIEND_REQUEST_RESOLVED', requestId, status, userId: resolvedUserId, friendId: resolvedFriendId };
    sendToUser(resolvedUserId, packet);
    sendToUser(resolvedFriendId, packet);
  }
  res.json({ ok: true });
});

app.get('/api/friends/:userId', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const userId = req.params.userId;
  if (identity.uid !== userId) return res.status(403).json({ ok: false, error: 'FORBIDDEN' });
  res.json({ ok: true, friends: friendsMapStore.get(userId) || [] });
});

app.post('/api/friends/remove', (req: Request, res: Response) => {
  const { userId, friendId } = req.body || {};
  if (userId && friendId) {
    applyMutualFriendRemove(String(userId), String(friendId));
  }
  res.json({ ok: true });
});

// 3b. WhatsApp-style Private Groups APIs
app.get('/api/groups/user/:userId', (req: Request, res: Response) => {
  const userId = req.params.userId;
  const groups = Array.from(whatsappGroupsMap.values())
    .filter((g: any) => Array.isArray(g.memberIds) ? g.memberIds.includes(userId) : g.createdBy === userId)
    .sort((a: any, b: any) => (b.lastMessageAt || b.createdAt || 0) - (a.lastMessageAt || a.createdAt || 0));
  res.json({ ok: true, groups });
});

app.post('/api/groups', (req: Request, res: Response) => {
  const group = req.body?.group || req.body;
  const initialMessage = req.body?.initialMessage;
  if (!group?.id || !group?.name) {
    return res.status(400).json({ ok: false, error: 'بيانات الجروب غير مكتملة' });
  }
  whatsappGroupsMap.set(group.id, group);
  persistWhatsAppGroups();
  if (initialMessage?.id) {
    const list = whatsappGroupMsgsMap.get(group.id) || [];
    if (!list.some((m: any) => m.id === initialMessage.id)) {
      list.push(initialMessage);
      whatsappGroupMsgsMap.set(group.id, list);
      persistWhatsAppGroupMsgs();
    }
  }
  const members = Array.isArray(group.memberIds) ? group.memberIds : [];
  notifyGroupMembers(members, { type: 'WHATSAPP_GROUPS_UPDATED', group });
  res.json({ ok: true, group });
});

app.patch('/api/groups/:groupId', (req: Request, res: Response) => {
  const groupId = req.params.groupId;
  const existing = whatsappGroupsMap.get(groupId);
  if (!existing) {
    return res.status(404).json({ ok: false, error: 'الجروب غير موجود' });
  }
  const updated = { ...existing, ...(req.body?.updates || req.body || {}), id: groupId };
  whatsappGroupsMap.set(groupId, updated);
  persistWhatsAppGroups();
  notifyGroupMembers(Array.isArray(updated.memberIds) ? updated.memberIds : [], {
    type: 'WHATSAPP_GROUPS_UPDATED',
    group: updated,
  });
  res.json({ ok: true, group: updated });
});

app.post('/api/groups/:groupId/members/add', (req: Request, res: Response) => {
  const groupId = req.params.groupId;
  const { memberIds, memberDetails, systemMessage } = req.body || {};
  const existing = whatsappGroupsMap.get(groupId);
  if (!existing) return res.status(404).json({ ok: false, error: 'الجروب غير موجود' });
  const mergedIds = Array.from(new Set([...(existing.memberIds || []), ...(Array.isArray(memberIds) ? memberIds : [])]));
  const mergedDetails = { ...(existing.memberDetails || {}), ...(memberDetails || {}) };
  const updated = {
    ...existing,
    memberIds: mergedIds,
    memberDetails: mergedDetails,
    ...(systemMessage ? { lastMessage: systemMessage.content, lastMessageAt: systemMessage.timestamp, lastSenderName: systemMessage.senderName } : {}),
  };
  whatsappGroupsMap.set(groupId, updated);
  persistWhatsAppGroups();
  if (systemMessage?.id) {
    const msgs = whatsappGroupMsgsMap.get(groupId) || [];
    msgs.push(systemMessage);
    whatsappGroupMsgsMap.set(groupId, msgs);
    persistWhatsAppGroupMsgs();
    notifyGroupMembers(mergedIds, { type: 'WHATSAPP_GROUP_MESSAGE', groupId, message: systemMessage });
  }
  notifyGroupMembers(mergedIds, { type: 'WHATSAPP_GROUPS_UPDATED', group: updated });
  res.json({ ok: true, group: updated });
});

app.post('/api/groups/:groupId/members/remove', (req: Request, res: Response) => {
  const groupId = req.params.groupId;
  const { targetUserId, systemMessage } = req.body || {};
  const existing = whatsappGroupsMap.get(groupId);
  if (!existing) return res.status(404).json({ ok: false, error: 'الجروب غير موجود' });
  const prevMembers = Array.isArray(existing.memberIds) ? existing.memberIds : [];
  const nextIds = prevMembers.filter((id: string) => id !== targetUserId);
  const nextAdmins = (existing.adminIds || []).filter((id: string) => id !== targetUserId);
  const nextDetails = { ...(existing.memberDetails || {}) };
  delete nextDetails[targetUserId];
  const updated = {
    ...existing,
    memberIds: nextIds,
    adminIds: nextAdmins,
    memberDetails: nextDetails,
    ...(systemMessage ? { lastMessage: systemMessage.content, lastMessageAt: systemMessage.timestamp, lastSenderName: systemMessage.senderName } : {}),
  };
  whatsappGroupsMap.set(groupId, updated);
  persistWhatsAppGroups();
  if (systemMessage?.id) {
    const msgs = whatsappGroupMsgsMap.get(groupId) || [];
    msgs.push(systemMessage);
    whatsappGroupMsgsMap.set(groupId, msgs);
    persistWhatsAppGroupMsgs();
    notifyGroupMembers(prevMembers, { type: 'WHATSAPP_GROUP_MESSAGE', groupId, message: systemMessage });
  }
  notifyGroupMembers(prevMembers, { type: 'WHATSAPP_GROUPS_UPDATED', group: updated, removedMemberId: targetUserId });
  res.json({ ok: true, group: updated });
});

app.get('/api/groups/:groupId/messages', (req: Request, res: Response) => {
  const groupId = req.params.groupId;
  const msgs = (whatsappGroupMsgsMap.get(groupId) || [])
    .slice()
    .sort((a: any, b: any) => (a.timestamp || 0) - (b.timestamp || 0));
  res.json({ ok: true, messages: msgs });
});

app.post('/api/groups/:groupId/messages', (req: Request, res: Response) => {
  const groupId = req.params.groupId;
  const { message, groupUpdates } = req.body || {};
  if (!message?.id) return res.status(400).json({ ok: false });
  const list = whatsappGroupMsgsMap.get(groupId) || [];
  if (!list.some((m: any) => m.id === message.id)) {
    list.push(message);
    if (list.length > 250) list.shift();
    whatsappGroupMsgsMap.set(groupId, list);
    persistWhatsAppGroupMsgs();
  }
  const existingGroup = whatsappGroupsMap.get(groupId);
  if (existingGroup) {
    const updatedGroup = {
      ...existingGroup,
      ...(groupUpdates || {}),
      lastMessage: groupUpdates?.lastMessage || message.content || 'رسالة جديدة',
      lastMessageAt: message.timestamp || Date.now(),
      lastSenderName: message.senderName || existingGroup.lastSenderName || '',
    };
    whatsappGroupsMap.set(groupId, updatedGroup);
    persistWhatsAppGroups();
    const members = Array.isArray(updatedGroup.memberIds) ? updatedGroup.memberIds : [];
    notifyGroupMembers(members, { type: 'WHATSAPP_GROUP_MESSAGE', groupId, message });
    notifyGroupMembers(members, { type: 'WHATSAPP_GROUPS_UPDATED', group: updatedGroup });
  } else {
    broadcastToAll({ type: 'WHATSAPP_GROUP_MESSAGE', groupId, message });
  }
  res.json({ ok: true, message });
});

app.post('/api/groups/:groupId/messages/:messageId/reaction', (req: Request, res: Response) => {
  const { groupId, messageId } = req.params;
  const { emoji, userId } = req.body || {};
  const list = whatsappGroupMsgsMap.get(groupId) || [];
  const idx = list.findIndex((m: any) => m.id === messageId);
  if (idx >= 0 && emoji && userId) {
    const msg = { ...list[idx] };
    const reactions: Record<string, string[]> = { ...(msg.reactions || {}) };
    const users = new Set<string>(Array.isArray(reactions[emoji]) ? reactions[emoji] : []);
    if (users.has(userId)) users.delete(userId);
    else users.add(userId);
    if (users.size === 0) delete reactions[emoji];
    else reactions[emoji] = Array.from(users);
    msg.reactions = reactions;
    list[idx] = msg;
    whatsappGroupMsgsMap.set(groupId, list);
    persistWhatsAppGroupMsgs();
    const group = whatsappGroupsMap.get(groupId);
    notifyGroupMembers(Array.isArray(group?.memberIds) ? group.memberIds : [], {
      type: 'WHATSAPP_GROUP_MESSAGE',
      groupId,
      message: msg,
    });
  }
  res.json({ ok: true });
});

app.post('/api/groups/:groupId/read', (req: Request, res: Response) => {
  const groupId = req.params.groupId;
  const { userId } = req.body || {};
  const group = whatsappGroupsMap.get(groupId);
  if (group && userId) {
    const unreadCounts = { ...(group.unreadCounts || {}), [userId]: 0 };
    const updated = { ...group, unreadCounts };
    whatsappGroupsMap.set(groupId, updated);
    persistWhatsAppGroups();
  }
  res.json({ ok: true });
});

// 3c. Authoritative Random Ludo Matchmaking & Match Sync APIs
app.get('/api/ludo/queue', requireHttpIdentity, (_req: Request, res: Response) => {
  res.json({ ok: true, entries: getActiveLudoQueue() });
});

app.post('/api/ludo/queue/join', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const entry = req.body?.entry || req.body;
  if (!entry?.userId || String(entry.userId) !== identity.uid) return res.status(403).json({ ok: false, error: 'QUEUE_IDENTITY_MISMATCH' });
  const now = Date.now();
  const normalized = {
    userId: String(entry.userId),
    userName: String(entry.userName || 'لاعب شات مصر'),
    userAvatar: String(entry.userAvatar || ''),
    userRole: String(entry.userRole || 'member'),
    playerCount: entry.playerCount === 4 ? 4 : entry.playerCount === 3 ? 3 : 2,
    betCoins: Math.max(0, Number(entry.betCoins) || 0),
    joinedAt: Number(entry.joinedAt) || now,
    updatedAt: now,
    status: 'waiting',
    matchId: null,
    hostId: null,
    opponentId: null,
    opponentName: null,
    opponentAvatar: null,
  };
  ludoQueueMap.set(normalized.userId, normalized);
  const entries = getActiveLudoQueue();
  broadcastToAll({ type: 'LUDO_QUEUE_UPDATED', entries });
  res.json({ ok: true, entry: normalized, entries });
});

app.post('/api/ludo/queue/heartbeat', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const userId = String(req.body?.userId || '').trim();
  if (userId !== identity.uid) return res.status(403).json({ ok: false, error: 'QUEUE_IDENTITY_MISMATCH' });
  if (!userId) return res.status(400).json({ ok: false });
  const existing = ludoQueueMap.get(userId);
  if (!existing) {
    return res.json({ ok: true, entry: null, entries: getActiveLudoQueue() });
  }
  if (existing.status === 'matched' && existing.matchId) {
    return res.json({ ok: true, entry: existing, entries: getActiveLudoQueue() });
  }
  existing.updatedAt = Date.now();
  ludoQueueMap.set(userId, existing);
  const entries = getActiveLudoQueue();
  broadcastToAll({ type: 'LUDO_QUEUE_UPDATED', entries });
  res.json({ ok: true, entry: existing, entries });
});

app.post('/api/ludo/queue/leave', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const userId = String(req.body?.userId || '').trim();
  if (userId !== identity.uid) return res.status(403).json({ ok: false, error: 'QUEUE_IDENTITY_MISMATCH' });
  if (userId && ludoQueueMap.has(userId)) {
    ludoQueueMap.delete(userId);
    broadcastToAll({ type: 'LUDO_QUEUE_UPDATED', entries: getActiveLudoQueue() });
  }
  res.json({ ok: true });
});

app.post('/api/ludo/queue/pair', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const { requesterId, opponentId, match } = req.body || {};
  if (String(requesterId || '') !== identity.uid) return res.status(403).json({ ok: false, error: 'ONLY_REQUESTER_CAN_PAIR' });
  if (!requesterId || !opponentId || requesterId === opponentId) {
    return res.status(400).json({ ok: false, error: 'بيانات المطابقة غير صالحة' });
  }
  pruneLudoQueue();
  const reqEntry = ludoQueueMap.get(String(requesterId));
  const oppEntry = ludoQueueMap.get(String(opponentId));

  // If either was already matched recently, return that existing match info so both join the same room
  if (reqEntry?.status === 'matched' && reqEntry.matchId) {
    return res.json({
      ok: true,
      alreadyMatched: true,
      matchId: reqEntry.matchId,
      hostId: reqEntry.hostId,
      match: ludoMatchesMap.get(`${reqEntry.hostId}__${reqEntry.matchId}`) || null,
    });
  }
  if (!reqEntry || !oppEntry || reqEntry.status !== 'waiting' || oppEntry.status !== 'waiting') {
    return res.json({ ok: false, reason: 'unavailable', entries: getActiveLudoQueue() });
  }

  const now = Date.now();
  const hostId = String(match?.hostId || requesterId);
  const requestedPlayers = Array.isArray(match?.players) ? match.players.map(String) : [];
  if (hostId !== identity.uid || !requestedPlayers.includes(identity.uid) || !requestedPlayers.includes(String(opponentId))) return res.status(403).json({ ok: false, error: 'MATCH_PARTICIPANTS_MISMATCH' });
  const matchId = String(match?.id || `ludo_${now}_${Math.random().toString(36).slice(2, 6)}`);
  const fullMatch = match
    ? { ...match, id: matchId, hostId, updatedAt: now }
    : { id: matchId, hostId, status: 'playing', createdAt: now, updatedAt: now };

  ludoMatchesMap.set(`${hostId}__${matchId}`, fullMatch);

  const reqMatched = {
    ...reqEntry,
    status: 'matched',
    matchId,
    hostId,
    opponentId: oppEntry.userId,
    opponentName: oppEntry.userName,
    opponentAvatar: oppEntry.userAvatar || '',
    updatedAt: now,
  };
  const oppMatched = {
    ...oppEntry,
    status: 'matched',
    matchId,
    hostId,
    opponentId: reqEntry.userId,
    opponentName: reqEntry.userName,
    opponentAvatar: reqEntry.userAvatar || '',
    updatedAt: now,
  };
  ludoQueueMap.set(String(requesterId), reqMatched);
  ludoQueueMap.set(String(opponentId), oppMatched);

  const entries = getActiveLudoQueue();
  broadcastToAll({ type: 'LUDO_QUEUE_UPDATED', entries });

  const matchPacketReq = {
    type: 'LUDO_MATCHED',
    matchId,
    hostId,
    opponentId: oppEntry.userId,
    opponentName: oppEntry.userName,
    opponentAvatar: oppEntry.userAvatar || '',
    match: fullMatch,
  };
  const matchPacketOpp = {
    type: 'LUDO_MATCHED',
    matchId,
    hostId,
    opponentId: reqEntry.userId,
    opponentName: reqEntry.userName,
    opponentAvatar: reqEntry.userAvatar || '',
    match: fullMatch,
  };
  sendToUser(String(requesterId), matchPacketReq);
  sendToUser(String(opponentId), matchPacketOpp);
  sendToMatchPlayers(fullMatch, { type: 'LUDO_MATCH_UPDATED', hostId, matchId, match: fullMatch });

  return res.json({ ok: true, matchId, hostId, match: fullMatch });
});

app.post('/api/ludo/matches', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const match = req.body?.match || req.body;
  const players = Array.isArray(match?.players) ? match.players.map(String) : [];
  if (!match?.id || !match?.hostId || String(match.hostId) !== identity.uid || !players.includes(identity.uid)) return res.status(403).json({ ok: false, error: 'MATCH_HOST_IDENTITY_MISMATCH' });
  const key = `${match.hostId}__${match.id}`;
  const stored = { ...match, updatedAt: Date.now() };
  ludoMatchesMap.set(key, stored);
  sendToMatchPlayers(stored, { type: 'LUDO_MATCH_UPDATED', hostId: match.hostId, matchId: match.id, match: stored });
  res.json({ ok: true, match: stored });
});

app.get('/api/ludo/matches/:hostId/:matchId', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const { hostId, matchId } = req.params;
  const match = ludoMatchesMap.get(`${hostId}__${matchId}`) || null;
  const players = Array.isArray(match?.players) ? match.players.map(String) : [];
  if (match && !players.includes(identity.uid)) return res.status(403).json({ ok: false, error: 'MATCH_PARTICIPANTS_ONLY' });
  res.json({ ok: Boolean(match), match });
});

app.patch('/api/ludo/matches/:hostId/:matchId', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const { hostId, matchId } = req.params;
  const patch = req.body?.patch || req.body || {};
  const key = `${hostId}__${matchId}`;
  const existing = ludoMatchesMap.get(key);
  if (!existing) {
    return res.json({ ok: false, match: null });
  }
  const existingPlayers = Array.isArray(existing.players) ? existing.players.map(String) : [];
  if (!existingPlayers.includes(identity.uid)) return res.status(403).json({ ok: false, error: 'MATCH_PARTICIPANTS_ONLY' });
  const updated = applyDotPatch(existing, { ...patch, updatedAt: Date.now() });
  ludoMatchesMap.set(key, updated);
  sendToMatchPlayers(updated, { type: 'LUDO_MATCH_UPDATED', hostId, matchId, match: updated });
  res.json({ ok: true, match: updated });
});

// 4. Forum APIs (7-day TTL)
app.get('/api/forum/posts', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const friendIds = new Set((friendsMapStore.get(identity.uid) || []).map((f: any) => String(f?.friendId || f?.id || '')).filter(Boolean));
  const posts = Array.from(forumPostsStoreMap.values())
    .filter((p: any) => !isMessageExpired(p, FORUM_POST_TTL_MS) && (String(p.authorId || '') === identity.uid || friendIds.has(String(p.authorId || ''))))
    .sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0));
  res.json({ ok: true, posts });
});

app.post('/api/forum/posts', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const post = req.body?.post || req.body;
  if (!post?.id || String(post.authorId || '') !== identity.uid) {
    return res.status(403).json({ ok: false, error: 'FORUM_AUTHOR_IDENTITY_MISMATCH' });
  }
  const savedPost = { ...post, expiresAt: post.expiresAt || ((post.createdAt || Date.now()) + FORUM_POST_TTL_MS) };
  forumPostsStoreMap.set(post.id, savedPost);
  persistForumPosts();
  sendToUserAndFriends(identity.uid, { type: 'FORUM_UPDATED', post: savedPost });
  res.json({ ok: true, post: savedPost });
});

app.post('/api/forum/posts/:postId/like', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const postId = req.params.postId;
  const userId = identity.uid;
  const post = forumPostsStoreMap.get(postId);
  if (!userId) return res.status(400).json({ ok: false, error: 'userId required' });
  if (!post) return res.status(404).json({ ok: false, error: 'Post not found' });
  const likedBy = new Set<string>(Array.isArray(post.likedBy) ? post.likedBy : []);
  if (likedBy.has(userId)) likedBy.delete(userId); else likedBy.add(userId);
  post.likedBy = Array.from(likedBy);
  post.likesCount = post.likedBy.length;
  post.likedUsers = post.likedBy;
  forumPostsStoreMap.set(postId, post);
  persistForumPosts();
  sendToUserAndFriends(String(post?.authorId || ''), { type: 'FORUM_UPDATED', post });
  res.json({ ok: true, post, liked: likedBy.has(userId) });
});

app.delete('/api/forum/posts/:postId', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const postId = req.params.postId;
  const post = forumPostsStoreMap.get(postId);
  if (post && String(post.authorId || '') !== identity.uid) return res.status(403).json({ ok: false, error: 'AUTHOR_ONLY' });
  if (postId && post) {
    forumPostsStoreMap.delete(postId);
    persistForumPosts();
  }
  res.json({ ok: true });
});

app.get('/api/forum/posts/:postId/comments', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const postId = req.params.postId;
  const post = forumPostsStoreMap.get(postId);
  const friends = new Set((friendsMapStore.get(identity.uid) || []).map((f: any) => String(f?.friendId || f?.id || '')));
  if (!post || (String(post.authorId || '') !== identity.uid && !friends.has(String(post.authorId || '')))) return res.status(404).json({ ok: false, error: 'POST_NOT_FOUND' });
  res.json({ ok: true, comments: forumCommentsMap.get(postId) || [] });
});

app.post('/api/forum/posts/:postId/comments', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const postId = req.params.postId;
  const comment = req.body?.comment || req.body;
  if (!comment) return res.status(400).json({ ok: false });
  if (String(comment.userId || comment.authorId || '') !== identity.uid) return res.status(403).json({ ok: false, error: 'COMMENT_IDENTITY_MISMATCH' });
  const post = forumPostsStoreMap.get(postId);
  const friends = new Set((friendsMapStore.get(identity.uid) || []).map((f: any) => String(f?.friendId || f?.id || '')));
  if (!post || (String(post.authorId || '') !== identity.uid && !friends.has(String(post.authorId || '')))) return res.status(404).json({ ok: false, error: 'POST_NOT_FOUND' });
  const list = forumCommentsMap.get(postId) || [];
  if (!list.some((c: any) => c?.id === comment.id)) {
    list.push(comment);
    forumCommentsMap.set(postId, list);
    persistForumComments();
  }
  const post = forumPostsStoreMap.get(postId);
  if (post) {
    post.commentsCount = list.length;
    forumPostsStoreMap.set(postId, post);
    persistForumPosts();
    sendToUserAndFriends(String(post?.authorId || ''), { type: 'FORUM_UPDATED', post });
  }
  sendToUserAndFriends(String(post?.authorId || comment?.authorId || comment?.userId || ''), { type: 'FORUM_COMMENT_ADDED', postId, comment });
  res.json({ ok: true, comment });
});

// 5. Stories APIs (24-hour TTL)
app.get('/api/stories', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const friendIds = new Set((friendsMapStore.get(identity.uid) || []).map((f: any) => String(f?.friendId || f?.id || '')).filter(Boolean));
  const stories = Array.from(storiesStoreMap.values())
    .filter((story: any) => !isMessageExpired(story, STORY_TTL_MS) && (String(story.userId || '') === identity.uid || friendIds.has(String(story.userId || ''))))
    .sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0));
  res.json({ ok: true, stories });
});

app.post('/api/stories', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const story = req.body?.story || req.body;
  if (!story?.id || String(story.userId || '') !== identity.uid) return res.status(403).json({ ok: false, error: 'STORY_AUTHOR_IDENTITY_MISMATCH' });
  const enriched = { ...story, expiresAt: story.expiresAt || ((story.createdAt || Date.now()) + STORY_TTL_MS) };
  storiesStoreMap.set(story.id, enriched);
  persistStories();
  sendToUserAndFriends(identity.uid, { type: 'STORIES_UPDATED', story: enriched });
  res.json({ ok: true, story: enriched });
});

app.post('/api/stories/:storyId/like', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const storyId = req.params.storyId;
  const userId = identity.uid;
  const story = storiesStoreMap.get(storyId);
  if (!userId) return res.status(400).json({ ok: false, error: 'userId required' });
  if (!story || isMessageExpired(story, STORY_TTL_MS)) return res.status(404).json({ ok: false, error: 'Story not found or expired' });
  const likedBy = new Set<string>(Array.isArray(story.likedBy) ? story.likedBy : []);
  if (likedBy.has(userId)) likedBy.delete(userId); else likedBy.add(userId);
  story.likedBy = Array.from(likedBy);
  story.likedUsers = story.likedBy;
  story.likesCount = story.likedBy.length;
  storiesStoreMap.set(storyId, story);
  persistStories();
  sendToUserAndFriends(String(story?.userId || ''), { type: 'STORIES_UPDATED', story });
  res.json({ ok: true, story, liked: likedBy.has(userId) });
});

app.delete('/api/stories/:storyId', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const storyId = req.params.storyId;
  const story = storiesStoreMap.get(storyId);
  if (story && String(story.userId || '') !== identity.uid) return res.status(403).json({ ok: false, error: 'AUTHOR_ONLY' });
  if (storyId && story) {
    storiesStoreMap.delete(storyId);
    persistStories();
  }
  res.json({ ok: true });
});

app.get('/api/stories/:storyId/comments', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const storyId = req.params.storyId;
  const story = storiesStoreMap.get(storyId);
  const friends = new Set((friendsMapStore.get(identity.uid) || []).map((f: any) => String(f?.friendId || f?.id || '')));
  if (!story || (String(story.userId || '') !== identity.uid && !friends.has(String(story.userId || '')))) return res.status(404).json({ ok: false, error: 'STORY_NOT_FOUND' });
  res.json({ ok: true, comments: storyCommentsMap.get(storyId) || [] });
});

app.post('/api/stories/:storyId/comments', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const storyId = req.params.storyId;
  const comment = req.body?.comment || req.body;
  if (!comment) return res.status(400).json({ ok: false });
  if (String(comment.userId || comment.authorId || '') !== identity.uid) return res.status(403).json({ ok: false, error: 'COMMENT_IDENTITY_MISMATCH' });
  const story = storiesStoreMap.get(storyId);
  const friends = new Set((friendsMapStore.get(identity.uid) || []).map((f: any) => String(f?.friendId || f?.id || '')));
  if (!story || (String(story.userId || '') !== identity.uid && !friends.has(String(story.userId || '')))) return res.status(404).json({ ok: false, error: 'STORY_NOT_FOUND' });
  const list = storyCommentsMap.get(storyId) || [];
  if (!list.some((c: any) => c?.id === comment.id)) {
    list.push(comment);
    storyCommentsMap.set(storyId, list);
    persistStoryComments();
  }
  const story = storiesStoreMap.get(storyId);
  if (story) {
    story.commentsCount = list.length;
    storiesStoreMap.set(storyId, story);
    persistStories();
    sendToUserAndFriends(String(story?.userId || ''), { type: 'STORIES_UPDATED', story });
  }
  sendToUserAndFriends(String(story?.userId || comment?.userId || ''), { type: 'STORY_COMMENT_ADDED', storyId, comment });
  res.json({ ok: true, comment });
});

// 6. Notifications APIs
app.get('/api/notifications/:userId', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const userId = req.params.userId;
  if (identity.uid !== userId) return res.status(403).json({ ok: false, error: 'FORBIDDEN' });
  res.json({ ok: true, notifications: notificationsStoreMap.get(userId) || [] });
});

app.post('/api/notifications/send', requireHttpIdentity, (req: Request, res: Response) => {
  const identity = (req as any).verifiedFirebaseIdentity as VerifiedSocketIdentity;
  const notif = req.body?.notification || req.body;
  if (!notif?.targetUserId) return res.status(400).json({ ok: false });
  if (String(notif.actorId || '') !== identity.uid) return res.status(403).json({ ok: false, error: 'NOTIFICATION_ACTOR_MISMATCH' });
  const uid = notif.targetUserId;
  const list = notificationsStoreMap.get(uid) || [];
  list.unshift(notif);
  if (list.length > 50) list.pop();
  notificationsStoreMap.set(uid, list);
  persistNotifications();
  sendToUser(uid, { type: 'NEW_USER_NOTIFICATION', notification: notif });
  res.json({ ok: true, notification: notif });
});


// Automated & Manual Daily Backups API
const BACKUP_FILE_PATH = path.resolve(process.cwd(), '.daily-backups.json');

function readBackupsFile(): any[] {
  try {
    if (fs.existsSync(BACKUP_FILE_PATH)) {
      const raw = fs.readFileSync(BACKUP_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {}
  return [];
}

function writeBackupsFile(list: any[]) {
  try {
    fs.writeFileSync(BACKUP_FILE_PATH, JSON.stringify(list.slice(0, 14), null, 2), 'utf8');
  } catch {}
}

app.get('/api/backups', requireHttpOwner, (_req: Request, res: Response) => {
  res.json({ backups: readBackupsFile() });
});

app.post('/api/backups', requireHttpOwner, (req: Request, res: Response) => {
  const dateKey = String(req.body?.dateKey || new Date().toISOString().split('T')[0]);
  const createdBy = String(req.body?.createdBy || 'النظام التلقائي');
  const existing = readBackupsFile();
  const snapshot = {
    id: `bak_${dateKey}_${Date.now()}`,
    dateKey,
    createdAt: Date.now(),
    createdBy,
    usersCount: Number(req.body?.usersCount) || usersStore.size,
    roomsCount: Number(req.body?.roomsCount) || messagesByRoom.size,
    postsCount: Number(req.body?.postsCount) || 0,
    usersData: Array.isArray(req.body?.usersData) ? req.body.usersData : Array.from(usersStore.values()).slice(0, 100),
    notes: String(req.body?.notes || 'نسخة احتياطية يومية تلقائية'),
  };
  const filtered = existing.filter((b: any) => b.dateKey !== dateKey);
  filtered.unshift(snapshot);
  writeBackupsFile(filtered);
  res.json({ ok: true, backup: snapshot });
});

// Persistent Free Trials, Welcome Bonus & Referral Ledger Endpoints
const TRIALS_LEDGER_FILE = path.resolve(process.cwd(), '.trials-referrals.json');
interface TrialsLedgerData {
  trialsByKey: Record<string, Record<string, { used: boolean; usedAt: number }>>;
  welcomeClaimedKeys: Record<string, boolean>;
  referrals: Array<{
    referrerId: string;
    referredUserId: string;
    deviceId: string;
    referrerReward: number;
    referredReward: number;
    createdAt: number;
  }>;
}

function readTrialsLedger(): TrialsLedgerData {
  try {
    if (fs.existsSync(TRIALS_LEDGER_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TRIALS_LEDGER_FILE, 'utf8'));
      return {
        trialsByKey: parsed?.trialsByKey || {},
        welcomeClaimedKeys: parsed?.welcomeClaimedKeys || {},
        referrals: Array.isArray(parsed?.referrals) ? parsed.referrals : [],
      };
    }
  } catch {}
  return { trialsByKey: {}, welcomeClaimedKeys: {}, referrals: [] };
}

function writeTrialsLedger(data: TrialsLedgerData) {
  try {
    fs.writeFileSync(TRIALS_LEDGER_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch {}
}

app.get('/api/trials/status', (req: Request, res: Response) => {
  const userId = String(req.query.userId || '').trim();
  const deviceId = String(req.query.deviceId || '').trim();
  const ledger = readTrialsLedger();
  const mergedTrials: Record<string, { used: boolean; usedAt: number }> = {
    ...(userId ? ledger.trialsByKey[`uid_${userId}`] || {} : {}),
    ...(deviceId ? ledger.trialsByKey[`dev_${deviceId}`] || {} : {}),
  };
  const welcomeBonusClaimed = Boolean(
    (userId && ledger.welcomeClaimedKeys[`uid_${userId}`]) ||
      (deviceId && ledger.welcomeClaimedKeys[`dev_${deviceId}`])
  );
  const referralClaimed = Boolean(
    userId && ledger.referrals.some((r) => r.referredUserId === userId)
  );
  res.json({
    ok: true,
    trials: mergedTrials,
    welcomeBonusClaimed,
    referralClaimed,
  });
});

app.post('/api/trials/consume', (req: Request, res: Response) => {
  const userId = String(req.body?.userId || '').trim();
  const deviceId = String(req.body?.deviceId || '').trim();
  const feature = String(req.body?.feature || '').trim();
  const consumedAt = Number(req.body?.consumedAt) || Date.now();
  if ((!userId && !deviceId) || !feature) {
    return res.status(400).json({ ok: false, error: 'بيانات التجربة غير مكتملة' });
  }
  const ledger = readTrialsLedger();
  if (userId) {
    ledger.trialsByKey[`uid_${userId}`] = {
      ...(ledger.trialsByKey[`uid_${userId}`] || {}),
      [feature]: { used: true, usedAt: consumedAt },
    };
  }
  if (deviceId) {
    ledger.trialsByKey[`dev_${deviceId}`] = {
      ...(ledger.trialsByKey[`dev_${deviceId}`] || {}),
      [feature]: { used: true, usedAt: consumedAt },
    };
  }
  writeTrialsLedger(ledger);
  res.json({ ok: true, feature, consumedAt });
});

app.post('/api/bonus/welcome', (req: Request, res: Response) => {
  const userId = String(req.body?.userId || '').trim();
  const deviceId = String(req.body?.deviceId || '').trim();
  const amount = Math.max(0, Math.min(1000, Number(req.body?.amount) || 150));
  if (!userId) {
    return res.status(400).json({ ok: false, granted: false, error: 'userId required' });
  }
  const ledger = readTrialsLedger();
  const alreadyClaimed =
    Boolean(ledger.welcomeClaimedKeys[`uid_${userId}`]) ||
    Boolean(deviceId && ledger.welcomeClaimedKeys[`dev_${deviceId}`]);
  if (alreadyClaimed) {
    return res.json({ ok: true, granted: false, amount: 0 });
  }
  ledger.welcomeClaimedKeys[`uid_${userId}`] = true;
  if (deviceId) ledger.welcomeClaimedKeys[`dev_${deviceId}`] = true;
  writeTrialsLedger(ledger);
  res.json({ ok: true, granted: true, amount });
});

app.post('/api/bonus/referral', (req: Request, res: Response) => {
  const referrerId = String(req.body?.referrerId || '').trim();
  const referredUserId = String(req.body?.referredUserId || '').trim();
  const deviceId = String(req.body?.deviceId || '').trim();
  const referrerReward = Math.max(0, Math.min(1000, Number(req.body?.referrerReward) || 200));
  const referredReward = Math.max(0, Math.min(1000, Number(req.body?.referredReward) || 100));
  if (!referrerId || !referredUserId || referrerId === referredUserId) {
    return res.status(400).json({ ok: false, claimed: false, error: 'بيانات الإحالة غير صالحة' });
  }
  const ledger = readTrialsLedger();
  const already = ledger.referrals.some(
    (r) =>
      r.referredUserId === referredUserId ||
      (deviceId && r.deviceId && r.deviceId === deviceId)
  );
  if (already) {
    return res.json({ ok: true, claimed: false });
  }
  ledger.referrals.unshift({
    referrerId,
    referredUserId,
    deviceId,
    referrerReward,
    referredReward,
    createdAt: Date.now(),
  });
  writeTrialsLedger(ledger);
  res.json({ ok: true, claimed: true, referrerReward, referredReward });
});

app.post('/api/stats/visitors/visit', (req: Request, res: Response) => {
  const visitKey = String(req.body?.visitToken || req.body?.deviceId || '').trim();
  const clientHighest = Number(req.body?.clientHighestCount) || BASE_VISITORS_COUNT;
  let shouldIncrement = false;
  if (visitKey && !recordedVisitTokens.has(visitKey)) {
    recordedVisitTokens.add(visitKey);
    shouldIncrement = true;
  }
  const changed = raiseCumulativeVisitorsMonotonic(clientHighest, shouldIncrement ? 1 : 0);
  if (changed) {
    broadcastToAll({
      type: 'CUMULATIVE_VISITORS_UPDATE',
      count: cumulativeVisitorsCount
    });
  }
  res.json({ count: cumulativeVisitorsCount });
});

// Server-side HTTPS Radio Stream Health Check (avoids browser CORS false-negatives)
async function probeRadioStreamUrl(url?: string): Promise<boolean> {
  if (!url || !url.startsWith('https://')) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'Icy-MetaData': '1',
        'User-Agent': 'ShatMasrRadioChecker/1.0'
      }
    });
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    try {
      await response.body?.cancel();
    } catch {}
    if (!response.ok) return false;
    if (contentType.includes('text/html')) return false;
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

app.post('/api/radio/check', async (req: Request, res: Response) => {
  try {
    const stations = Array.isArray(req.body?.stations) ? req.body.stations.slice(0, 40) : [];
    const entries = await Promise.all(
      stations.map(async (st: { id?: string; streamUrl?: string; fallbackUrl?: string }) => {
        const id = String(st?.id || '').trim();
        if (!id) return null;
        const primaryOk = await probeRadioStreamUrl(st.streamUrl);
        if (primaryOk) return [id, true] as const;
        if (st.fallbackUrl) {
          const fallbackOk = await probeRadioStreamUrl(st.fallbackUrl);
          return [id, fallbackOk] as const;
        }
        return [id, false] as const;
      })
    );
    const availability: Record<string, boolean> = {};
    entries.forEach((entry) => {
      if (entry) availability[entry[0]] = entry[1];
    });
    res.json({ availability, checkedAt: Date.now() });
  } catch {
    res.status(500).json({ availability: {}, checkedAt: Date.now() });
  }
});

// Start server with Vite middleware in development
async function startServer() {
  const isDev = process.env.NODE_ENV !== 'production';

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: {
          server,
          path: '/vite-hmr',
        },
        hmr: false,
        watch: null,
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, {
      setHeaders: (res, filePath) => {
        if (
          filePath.endsWith('index.html') ||
          filePath.endsWith('sw.js') ||
          filePath.endsWith('registerSW.js') ||
          filePath.endsWith('manifest.webmanifest') ||
          filePath.endsWith('manifest.json')
        ) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        }
      }
    }));
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Realtime Server listening on http://0.0.0.0:${PORT} (WebSocket at ws://0.0.0.0:${PORT}/ws)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
