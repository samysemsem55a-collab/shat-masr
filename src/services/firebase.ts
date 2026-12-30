import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { 
  getFirestore, 
  initializeFirestore,
  collection, 
  doc, 
  setDoc, 
  getDoc,
  getDocs,
  updateDoc, 
  query, 
  orderBy, 
  limit,
  onSnapshot, 
  addDoc, 
  serverTimestamp,
  Firestore,
  increment,
  getDocFromServer,
  deleteDoc,
  where,
  arrayUnion,
  arrayRemove,
  deleteField,
  runTransaction,
  writeBatch,
  getCountFromServer,
  disableNetwork,
  enableNetwork,
  QueryDocumentSnapshot,
  DocumentData
} from 'firebase/firestore';
import {
  getStorage,
  ref as storageRef,
  uploadBytesResumable,
  getDownloadURL,
  FirebaseStorage
} from 'firebase/storage';
import { realtimeSocket, PinnedRoomMessage } from './realtimeSocket';
export type { PinnedRoomMessage };
import { 
  getDatabase, 
  ref, 
  onValue, 
  set, 
  push, 
  onDisconnect, 
  update,
  get,
  remove,
  goOnline,
  runTransaction as rtdbRunTransaction,
  Database,
  query as rtdbQuery,
  limitToLast,
  orderByChild,
  endBefore,
  serverTimestamp as rtdbServerTimestamp
} from 'firebase/database';
import { 
  getAuth, 
  onAuthStateChanged, 
  Auth,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  GoogleAuthProvider,
  signInWithPopup,
  signOut
} from 'firebase/auth';
import { Message, Room, User, UserRole, FriendRequest, Friend, ForumPost, ForumComment, ForumLikeUserSummary, SharedRoomMission, UserReport, StoryItem, StoryComment, BackupSnapshot } from '../types/chat';
import {
  CURRENT_USER,
  PRIMARY_OWNER_EMAIL,
  getDefaultAvatarForGender,
  isLegacyDicebearAvatar,
  sanitizeUserForStorage,
  saveCompactUserToStorage,
} from '../data/seedData';
import {
  PRESENCE_HEARTBEAT_MS,
  PRESENCE_OFFLINE_TIMEOUT_MS,
  resolveTimestampMs,
  setServerTimeOffsetMs,
  getServerNowMs
} from '../utils/presenceStatus';
import { isPaidMembershipRole, isStrictPaidVipRole } from '../utils/userRanks';
import {
  encryptChatText,
  decryptChatText,
  decryptMessageList,
  applyCachedMessageDecryption,
  tryDecryptChatTextSync,
  isEncryptedPayload,
  sanitizeTextPayload,
  sanitizeSafeMediaUrl,
  buildSafePublicRtdbProfile,
} from '../utils/messageCrypto';
import firebaseConfigJson from '../../firebase-applet-config.json';

// 1. Firebase Configuration from provided user credentials & applet config
export const firebaseConfig = {
  apiKey: (firebaseConfigJson as any).apiKey || "AIzaSyCF7ggMssPflJpnvzF22Ol55BHJbRCIZuY",
  authDomain: (firebaseConfigJson as any).authDomain || "shatmasr-c7e60.firebaseapp.com",
  databaseURL: (firebaseConfigJson as any).databaseURL || "https://shatmasr-c7e60-default-rtdb.firebaseio.com",
  projectId: (firebaseConfigJson as any).projectId || "shatmasr-c7e60",
  storageBucket: (firebaseConfigJson as any).storageBucket || "shatmasr-c7e60.firebasestorage.app",
  messagingSenderId: (firebaseConfigJson as any).messagingSenderId || "586338448855",
  appId: (firebaseConfigJson as any).appId || "1:586338448855:web:e359899b2f92d7aae3c792",
  measurementId: (firebaseConfigJson as any).measurementId || "G-JDPKPDB084",
  firestoreDatabaseId: (firebaseConfigJson as any).firestoreDatabaseId || "ai-studio-arabegyptchat-0f30a306-6748-4873-88b8-0dddc4cb5a41"
};

let app: FirebaseApp;
let db: Firestore | null = null;
let rtdb: Database | null = null;
let auth: Auth | null = null;
let storage: FirebaseStorage | null = null;
let isFirebaseAvailable = false;
let currentAuthUid: string | null = null;
async function fetchWithFirebaseAuth(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  if (auth?.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      headers.set('Authorization', `Bearer ${token}`);
    } catch {}
  }
  return fetch(input, { ...init, headers });
}


export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
  };
}

const FS_QUOTA_PAUSE_KEY = 'shat_masr_fs_quota_paused_until';
const FS_QUOTA_PAUSE_MS = 180_000;

function readSavedQuotaPauseUntil(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = Number(window.localStorage.getItem(FS_QUOTA_PAUSE_KEY) || '0');
    if (Number.isFinite(raw) && raw > Date.now()) {
      return raw;
    }
    if (raw > 0) {
      window.localStorage.removeItem(FS_QUOTA_PAUSE_KEY);
    }
  } catch {}
  return 0;
}

const initialQuotaPauseUntil = readSavedQuotaPauseUntil();
export let isFirestoreQuotaExceeded = initialQuotaPauseUntil > Date.now();
let firestoreWritePausedUntil = initialQuotaPauseUntil;
let hasDisabledFirestoreForQuota = false;
let quotaResumeTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleFirestoreQuotaResume(): void {
  if (typeof window === 'undefined' || !db || quotaResumeTimer) return;
  const delay = Math.max(250, firestoreWritePausedUntil - Date.now() + 100);
  quotaResumeTimer = setTimeout(async () => {
    quotaResumeTimer = null;
    if (!db) return;
    if (Date.now() < firestoreWritePausedUntil) {
      scheduleFirestoreQuotaResume();
      return;
    }
    try {
      await enableNetwork(db);
      clearFirestoreQuotaCircuitBreaker();
      hasFirestoreNetworkWarning = true;
      scheduleFirestoreNetworkRecovery();
      testConnection().catch(() => {});
    } catch (error) {
      hasFirestoreNetworkWarning = true;
      scheduleFirestoreNetworkRecovery();
      console.warn('[Firestore] Automatic network resume failed; retry scheduled.', error);
    }
  }, delay);
}

export function isQuotaExhaustedError(error: unknown): boolean {
  const errorMsg = error instanceof Error ? error.message : String(error || '');
  const code = (error as { code?: string })?.code || '';
  return (
    code === 'resource-exhausted' ||
    errorMsg.includes('resource-exhausted') ||
    errorMsg.includes('Quota exceeded') ||
    errorMsg.includes('Quota limit exceeded') ||
    errorMsg.includes('quota metric') ||
    errorMsg.includes('Using maximum backoff delay to prevent overloading the backend')
  );
}

function tripFirestoreQuotaCircuitBreaker(source: string): void {
  const until = Date.now() + FS_QUOTA_PAUSE_MS;
  isFirestoreQuotaExceeded = true;
  firestoreWritePausedUntil = Math.max(firestoreWritePausedUntil, until);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FS_QUOTA_PAUSE_KEY, String(until));
    } catch {}
  }
  if (db && !hasDisabledFirestoreForQuota) {
    hasDisabledFirestoreForQuota = true;
    disableNetwork(db).catch(() => {});
    console.warn(
      `[Firestore Quota Guard] Temporary pause after quota response (${source}); automatic resume is scheduled.`
    );
  }
  scheduleFirestoreQuotaResume();
}

function clearFirestoreQuotaCircuitBreaker(): void {
  if (quotaResumeTimer) {
    clearTimeout(quotaResumeTimer);
    quotaResumeTimer = null;
  }
  isFirestoreQuotaExceeded = false;
  firestoreWritePausedUntil = 0;
  hasDisabledFirestoreForQuota = false;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(FS_QUOTA_PAUSE_KEY);
    } catch {}
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errorMsg = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: string })?.code || '';
  if (isQuotaExhaustedError(error)) {
    tripFirestoreQuotaCircuitBreaker(`${operationType}:${path || 'unknown'}`);
    return;
  }
  const errInfo: FirestoreErrorInfo = {
    error: errorMsg,
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
    },
    operationType,
    path
  };
  console.warn('Firestore Error:', JSON.stringify(errInfo));
  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    errorMsg.includes('unavailable') ||
    errorMsg.includes('offline') ||
    errorMsg.includes('Could not reach Cloud Firestore backend')
  ) {
    hasFirestoreNetworkWarning = true;
    scheduleFirestoreNetworkRecovery();
  }
}

export const PUBLIC_MESSAGE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const DM_MESSAGE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const FORUM_POST_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const STORY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const ATTACHMENT_MEDIA_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function isMsgExpired(msg: { expiresAt?: number; timestamp?: number; createdAt?: number }, defaultTtlMs: number): boolean {
  const now = getServerNowMs();
  if (typeof msg.expiresAt === 'number' && msg.expiresAt > 0) {
    return msg.expiresAt <= now;
  }
  const base = msg.timestamp || msg.createdAt || now;
  return now - base > defaultTtlMs;
}

  try {
    app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    try {
      db = initializeFirestore(
        app,
        {
          experimentalForceLongPolling: true,
          ignoreUndefinedProperties: true
        },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }

    if (db && isFirestoreQuotaExceeded && !hasDisabledFirestoreForQuota) {
      hasDisabledFirestoreForQuota = true;
      disableNetwork(db).catch(() => {});
      scheduleFirestoreQuotaResume();
    }

    if (typeof window !== 'undefined' && !(window as any).__shatMasrFsQuotaObserverInstalled) {
      (window as any).__shatMasrFsQuotaObserverInstalled = true;
      const origConsoleError = console.error.bind(console);
      console.error = (...args: any[]) => {
        const joined = args.map((a) => (typeof a === 'string' ? a : a?.message || String(a || ''))).join(' ');
        if (
          joined.includes('@firebase/firestore') &&
          (joined.includes('resource-exhausted') ||
            joined.includes('Quota exceeded') ||
            joined.includes('Quota limit exceeded') ||
            joined.includes('Using maximum backoff delay to prevent overloading the backend'))
        ) {
          tripFirestoreQuotaCircuitBreaker('sdk_stream');
          return;
        }
        origConsoleError(...args);
      };
    }
  
  try {
    rtdb = getDatabase(app, firebaseConfig.databaseURL);
    if (rtdb) {
      onValue(ref(rtdb, '.info/serverTimeOffset'), (snap) => {
        const offset = snap.val();
        if (typeof offset === 'number' && Number.isFinite(offset)) {
          setServerTimeOffsetMs(offset);
        }
      });
    }
  } catch (err) {
    console.warn("Realtime Database init notice:", err);
  }

  try {
    storage = getStorage(app);
  } catch (err) {
    console.warn("Firebase Storage init notice:", err);
  }
  
  try {
    auth = getAuth(app);
    onAuthStateChanged(auth, (user) => {
      currentAuthUid = user ? user.uid : null;
    });
  } catch (err) {
    console.warn("Firebase Auth init notice:", err);
  }
  isFirebaseAvailable = true;
} catch (e) {
  console.warn("Firebase initialization notice:", e);
}

// Global window exposure for debugging and integrations
if (typeof window !== 'undefined') {
  (window as any).firebaseDB = rtdb;
  (window as any).firebaseAuth = auth;
  (window as any).firebaseFirestore = db;
}

export { db, rtdb, auth, storage, isFirebaseAvailable, currentAuthUid };

let isBrowserMarkedOffline =
  typeof navigator !== 'undefined' ? navigator.onLine === false : false;
let hasFirestoreNetworkWarning = false;
let lastFirestoreRecoveryAttemptAt = 0;
let recoveryRetryTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleFirestoreNetworkRecovery() {
  if (typeof window === 'undefined' || !db) return;
  if (isFirestoreQuotaExceeded) {
    scheduleFirestoreQuotaResume();
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (recoveryRetryTimer) return;
  const elapsed = Date.now() - lastFirestoreRecoveryAttemptAt;
  const delay = elapsed >= 12000 ? 1200 : Math.max(1500, 12000 - elapsed);
  recoveryRetryTimer = setTimeout(() => {
    recoveryRetryTimer = null;
    recoverFirebaseNetwork().catch(() => {});
  }, delay);
}

if (typeof window !== 'undefined' && db) {
  window.addEventListener('offline', () => {
    isBrowserMarkedOffline = true;
    hasFirestoreNetworkWarning = true;
  });
  let lastHiddenAt = 0;
  window.addEventListener('online', () => {
    isBrowserMarkedOffline = false;
    hasFirestoreNetworkWarning = true;
    recoverFirebaseNetwork(true).catch(() => {});
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        lastHiddenAt = Date.now();
      } else if (document.visibilityState === 'visible' && navigator.onLine !== false && db) {
        const wasHiddenLong = lastHiddenAt > 0 && Date.now() - lastHiddenAt >= 8000;
        if (isBrowserMarkedOffline || hasFirestoreNetworkWarning || wasHiddenLong) {
          recoverFirebaseNetwork(wasHiddenLong).catch(() => {});
        }
      }
    });
  }
}

export async function getFreshAuthToken(forceRefresh: boolean = false): Promise<string | null> {
  try {
    if (auth?.currentUser) {
      return await auth.currentUser.getIdToken(forceRefresh);
    }
  } catch (err) {
    console.warn('Auth token refresh notice:', err);
  }
  return null;
}

export async function recoverFirebaseNetwork(forceResume: boolean = false): Promise<void> {
  await getFreshAuthToken(false).catch(() => null);
  const onlineNow = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (!onlineNow) return;
  const now = Date.now();
  const minInterval = forceResume ? 2000 : 8000;
  if (
    (isBrowserMarkedOffline || hasFirestoreNetworkWarning || forceResume) &&
    now - lastFirestoreRecoveryAttemptAt >= minInterval
  ) {
    lastFirestoreRecoveryAttemptAt = now;
    isBrowserMarkedOffline = false;
    hasFirestoreNetworkWarning = false;
    if (rtdb) {
      try {
        goOnline(rtdb);
      } catch {}
    }
  }
}

realtimeSocket.setTokenProvider(getFreshAuthToken);
realtimeSocket.setNetworkRecoveryHandler(recoverFirebaseNetwork);

// Validate connection per SKILL instructions
export async function testConnection() {
  if (!db) return;
  if (isFirestoreQuotaExceeded) {
    if (Date.now() < firestoreWritePausedUntil) return;
    clearFirestoreQuotaCircuitBreaker();
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await Promise.race([
      getDocFromServer(doc(db, 'test', 'connection')),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('test_connection_timeout')), 5000)
      ),
    ]);
    clearFirestoreQuotaCircuitBreaker();
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      handleFirestoreError(error, OperationType.GET, 'test/connection');
      return;
    }
    const code = (error as { code?: string })?.code;
    if (code === 'permission-denied') {
      try {
        await getDocFromServer(doc(db, 'config', 'app_version'));
        clearFirestoreQuotaCircuitBreaker();
        return;
      } catch (innerErr) {
        if (isQuotaExhaustedError(innerErr)) {
          handleFirestoreError(innerErr, OperationType.GET, 'config/app_version');
          return;
        }
      }
    }
    if (code === 'unavailable' || code === 'deadline-exceeded') {
      hasFirestoreNetworkWarning = true;
      scheduleFirestoreNetworkRecovery();
      return;
    }
    if (error instanceof Error && error.message.includes('the client is offline')) {
      hasFirestoreNetworkWarning = true;
      scheduleFirestoreNetworkRecovery();
    }
  }
}

if (typeof window !== 'undefined' && db) {
  setTimeout(() => {
    testConnection().catch(() => {});
  }, 50);
}

export async function checkFirestoreHealth(): Promise<{ ok: boolean; latencyMs: number; projectId: string }> {
  const start = Date.now();
  if (!db || isFirestoreQuotaExceeded) {
    return { ok: !isFirestoreQuotaExceeded && Boolean(db), latencyMs: 0, projectId: firebaseConfig.projectId };
  }
  const withTimeout = <T,>(p: Promise<T>, ms: number = 3000): Promise<T> =>
    Promise.race([
      p,
      new Promise<T>((_, reject) => setTimeout(() => reject(new Error('health_timeout')), ms)),
    ]);
  try {
    await withTimeout(getDocFromServer(doc(db, 'stats', 'visitors')));
    return { ok: true, latencyMs: Math.max(1, Date.now() - start), projectId: firebaseConfig.projectId };
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      handleFirestoreError(err, OperationType.GET, 'stats/visitors');
      return { ok: false, latencyMs: Math.max(1, Date.now() - start), projectId: firebaseConfig.projectId };
    }
    try {
      await withTimeout(getDocFromServer(doc(db, 'config', 'app_version')));
      return { ok: true, latencyMs: Math.max(1, Date.now() - start), projectId: firebaseConfig.projectId };
    } catch (innerErr) {
      if (isQuotaExhaustedError(innerErr)) {
        handleFirestoreError(innerErr, OperationType.GET, 'config/app_version');
        return { ok: false, latencyMs: Math.max(1, Date.now() - start), projectId: firebaseConfig.projectId };
      }
      return { ok: true, latencyMs: Math.max(1, Date.now() - start), projectId: firebaseConfig.projectId };
    }
  }
}

// Cross-tab broadcast fallback channel for guaranteed zero-latency sync
const liveChatBus = typeof window !== 'undefined' ? new BroadcastChannel('arab_chat_firestore_bus') : null;

// ==========================================
// 1. REALTIME PRESENCE (Realtime Database .info/connected)
// ==========================================
// ==========================================
// 1. REALTIME PRESENCE (Firebase Realtime Database ONLY: presence/{userId})
// ==========================================
const roomPresenceSelfState = new Map<string, string | null>();
const typingThrottleMap = new Map<string, number>();

type RtdbPresenceListener = (presenceMap: Record<string, any>) => void;
const sharedRtdbPresenceListeners = new Set<RtdbPresenceListener>();
let sharedRtdbPresenceCache: Record<string, any> = {};
let sharedRtdbPresenceUnsub: (() => void) | null = null;
let sharedRtdbPresenceInitialized = false;

export function subscribeSharedRtdbPresence(listener: RtdbPresenceListener): () => void {
  sharedRtdbPresenceListeners.add(listener);
  if (sharedRtdbPresenceInitialized) {
    try {
      listener(sharedRtdbPresenceCache);
    } catch {}
  }

  if (!sharedRtdbPresenceUnsub && rtdb) {
    try {
      sharedRtdbPresenceUnsub = onValue(
        ref(rtdb, 'presence'),
        (snap) => {
          const val = snap.val();
          if (
            val === null &&
            typeof navigator !== 'undefined' &&
            navigator.onLine === false &&
            Object.keys(sharedRtdbPresenceCache).length > 0
          ) {
            return;
          }
          sharedRtdbPresenceCache = val && typeof val === 'object' ? val : {};
          sharedRtdbPresenceInitialized = true;
          sharedRtdbPresenceListeners.forEach((cb) => {
            try {
              cb(sharedRtdbPresenceCache);
            } catch {}
          });
        },
        (err) => {
          console.warn('RTDB presence listener notice:', err);
        }
      );
    } catch (e) {
      console.warn('RTDB presence setup notice:', e);
    }
  }

  return () => {
    sharedRtdbPresenceListeners.delete(listener);
    if (sharedRtdbPresenceListeners.size === 0 && sharedRtdbPresenceUnsub) {
      sharedRtdbPresenceUnsub();
      sharedRtdbPresenceUnsub = null;
      sharedRtdbPresenceInitialized = false;
      sharedRtdbPresenceCache = {};
    }
  };
}

export function subscribeToRoomPresence(
  roomId: string,
  user: User,
  onCountChange: (count: number, activeUsers: User[]) => void
): () => void {
  const presenceKey = `room_presence_${roomId}`;
  const rtdbUsersMap = new Map<string, User>();

  const emitRoomUsers = () => {
    const nowTs = getServerNowMs();
    const combined = new Map<string, User>();
    rtdbUsersMap.forEach((u, id) => {
      const seen = resolveTimestampMs(u.lastSeen ?? (u as any).lastSeenMs) || 0;
      if (u && u.id && u.isOnline === true && u.status !== 'offline' && seen > 0 && nowTs - seen <= PRESENCE_OFFLINE_TIMEOUT_MS) {
        const prev = combined.get(id);
        combined.set(id, { ...prev, ...u, isOnline: true, lastSeen: Math.max(prev?.lastSeen || 0, seen) });
      }
    });

    if (user?.id) {
      combined.set(user.id, { ...combined.get(user.id), ...user, currentRoom: roomId, isOnline: true, lastSeen: nowTs });
    }
    const list = Array.from(combined.values());
    try {
      localStorage.setItem(presenceKey, JSON.stringify(list));
    } catch {}
    onCountChange(Math.max(1, list.length), list);
  };

  if (user?.id) {
    roomPresenceSelfState.set(user.id, roomId);
    const nowTs = getServerNowMs();
    const selfPresenceDoc = {
      userId: user.id,
      id: user.id,
      username: user.name || user.username || 'عضو شات مصر',
      name: user.name || user.username || 'عضو شات مصر',
      avatar: user.avatar || '',
      role: user.role || 'member',
      vipBadge: user.vipBadge || '',
      countryFlag: user.countryFlag || '🇪🇬',
      badges: user.badges || [],
      gender: user.gender || 'male',
      frameStyle: user.frameStyle || '',
      status: user.status === 'offline' ? 'online' : (user.status || 'online'),
      currentRoom: roomId,
      isOnline: true,
      online: true,
      isBanned: Boolean(user.isBanned),
      isMuted: Boolean(user.isMuted),
      lastSeenMs: nowTs,
    };

    if (rtdb && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      const globalStatusRef = ref(rtdb, `presence/${user.id}`);
      onDisconnect(globalStatusRef)
        .update({
          isOnline: false,
          online: false,
          status: 'offline',
          currentRoom: null,
          currentPage: null,
          lastSeen: rtdbServerTimestamp(),
        })
        .catch(() => {});
      update(globalStatusRef, {
        ...selfPresenceDoc,
        lastSeen: rtdbServerTimestamp(),
      }).catch(() => {});
    }
  }

  const unsubPresence = subscribeSharedRtdbPresence((data) => {
    const nowTs = getServerNowMs();
    rtdbUsersMap.clear();
    if (data && typeof data === 'object') {
      Object.entries(data).forEach(([uid, u]: [string, any]) => {
        if (!u || typeof u !== 'object') return;
        const resolvedId = String(u.userId || u.id || uid);
        if (u.isOnline !== true || u.status === 'offline') return;
        if (u.currentRoom !== roomId) return;
        const seen = resolveTimestampMs(u.lastSeen ?? u.lastSeenMs) || 0;
        if (resolvedId === user.id || (seen > 0 && nowTs - seen <= PRESENCE_OFFLINE_TIMEOUT_MS)) {
          rtdbUsersMap.set(resolvedId, {
            ...u,
            id: resolvedId,
            name: u.username || u.name || 'عضو',
            username: u.username || u.name || resolvedId,
            avatar: u.avatar || '',
            isOnline: true,
            lastSeen: seen || nowTs
          } as User);
        }
      });
    }
    emitRoomUsers();
  });

  const freshnessInterval = setInterval(emitRoomUsers, 15000);
  emitRoomUsers();

  return () => {
    clearInterval(freshnessInterval);
    unsubPresence();
    if (user?.id && roomPresenceSelfState.get(user.id) === roomId) {
      roomPresenceSelfState.set(user.id, null);
      if (rtdb) {
        update(ref(rtdb, `presence/${user.id}`), {
          currentRoom: null,
          lastSeen: rtdbServerTimestamp(),
          lastSeenMs: getServerNowMs()
        }).catch(() => {});
      }
    }
  };
}

// Global Presence Tracker for all online users across the platform (RTDB + dedicated Firestore `presence` onSnapshot)
const activeSelfPresenceUsers = new Map<string, User>();

export function syncSelfPresenceProfile(user: User): void {
  if (!user || !user.id) return;
  activeSelfPresenceUsers.set(user.id, user);
  const nowTs = getServerNowMs();
  const basePayload = {
    userId: user.id,
    id: user.id,
    username: user.name || user.username || user.id,
    name: user.name || user.username || 'عضو شات مصر',
    avatar: user.avatar || '',
    role: user.role || 'member',
    vipBadge: user.vipBadge || '',
    verified: Boolean(user.verified || user.role === 'owner'),
    badges: user.badges || [],
    frameStyle: user.frameStyle || '',
    profileBanner: user.profileBanner || '',
    countryFlag: user.countryFlag || '🇪🇬',
    gender: user.gender || 'male',
    ...(typeof user.age === 'number' ? { age: user.age } : {}),
    status: user.status === 'offline' ? 'offline' : (user.status || 'online'),
    isBanned: !!user.isBanned,
    isMuted: !!user.isMuted,
    coins: Number(user.coins) || 0,
    ratingPoints: Number(user.ratingPoints) || 0,
    isOnline: user.status !== 'offline',
    online: user.status !== 'offline',
    ...(user.currentPage !== undefined ? { currentPage: user.currentPage } : {}),
    lastSeenMs: nowTs,
  };
  if (rtdb && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    update(ref(rtdb, `presence/${user.id}`), {
      ...basePayload,
      lastSeen: rtdbServerTimestamp(),
    }).catch(() => {});
  }
}

export function updatePresenceCurrentPage(userId: string, currentPage: string): void {
  if (!userId || !currentPage) return;
  const cached = activeSelfPresenceUsers.get(userId);
  if (cached) {
    activeSelfPresenceUsers.set(userId, { ...cached, currentPage });
  }
  const nowTs = getServerNowMs();
  if (rtdb && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    update(ref(rtdb, `presence/${userId}`), {
      currentPage,
      isOnline: true,
      online: true,
      lastSeen: rtdbServerTimestamp(),
      lastSeenMs: nowTs,
    }).catch(() => {});
  }
}

export function subscribeToGlobalPresence(
  user: User,
  onGlobalChange: (users: User[]) => void
): () => void {
  const globalKey = 'arab_chat_global_presence';
  const rtdbUsersMap = new Map<string, User>();
  let lastPresenceSignature = '';
  if (user && user.id) {
    activeSelfPresenceUsers.set(user.id, user);
  }

  const getLatestSelf = (): User => {
    if (!user?.id) return user;
    return activeSelfPresenceUsers.get(user.id) || user;
  };

  const emitPresence = () => {
    const nowTs = getServerNowMs();
    const selfUser = getLatestSelf();
    const combined = new Map<string, User>();

    const ingestPresenceMap = (source: Map<string, User>) => {
      source.forEach((u, id) => {
        if (!u || !id) return;
        const flagOnline = u.isOnline === true || (u as any).online === true;
        if (u.status === 'offline' || !flagOnline) return;
        const seen = resolveTimestampMs(u.lastSeen ?? (u as any).lastSeenMs);
        if (id !== selfUser?.id && (typeof seen !== 'number' || nowTs - seen > PRESENCE_OFFLINE_TIMEOUT_MS)) {
          return;
        }
        const existing = combined.get(id);
        combined.set(id, {
          ...existing,
          ...u,
          id,
          isOnline: true,
          lastSeen: Math.max(existing?.lastSeen || 0, seen || nowTs)
        });
      });
    };

    ingestPresenceMap(rtdbUsersMap);

    if (selfUser && selfUser.id) {
      if (selfUser.status === 'offline') {
        combined.delete(selfUser.id);
      } else {
        const prevSelf = combined.get(selfUser.id);
        combined.set(selfUser.id, {
          ...prevSelf,
          ...selfUser,
          isOnline: true,
          lastSeen: nowTs
        });
      }
    }

    const list = Array.from(combined.values());
    const sig = list
      .map(
        (u) =>
          `${u.id}:${u.name || ''}:${u.avatar || ''}:${u.status || ''}:${u.role || ''}:${u.vipBadge || ''}:${u.frameStyle || ''}:${u.verified ? 1 : 0}:${u.currentRoom || ''}:${u.countryFlag || ''}:${u.coins || 0}:${u.isBanned ? 1 : 0}:${u.isMuted ? 1 : 0}:${u.id === selfUser?.id ? 0 : (Number(u.lastSeen) || 0)}`
      )
      .sort()
      .join('|');
    if (sig === lastPresenceSignature) return;
    lastPresenceSignature = sig;
    try {
      localStorage.setItem(globalKey, JSON.stringify(list));
    } catch {}
    onGlobalChange(list);
  };

  if (user && user.id) {
    rtdbUsersMap.set(user.id, { ...user, isOnline: true, lastSeen: getServerNowMs() });
    emitPresence();
  }

  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let freshnessInterval: ReturnType<typeof setInterval> | null = null;
  let visibilityHandler: (() => void) | null = null;
  let focusOnlineHandler: (() => void) | null = null;
  let unsubConnected: (() => void) | null = null;
  let unsubAll: (() => void) | null = null;

  const buildOnlinePayload = (nowTs: number) => {
    const u = getLatestSelf();
    return {
      userId: u.id,
      id: u.id,
      username: u.name || u.username || u.id,
      name: u.name || u.username || 'عضو شات مصر',
      avatar: u.avatar || '',
      role: u.role || 'member',
      vipBadge: u.vipBadge || '',
      verified: Boolean(u.verified || u.role === 'owner'),
      badges: u.badges || [],
      frameStyle: u.frameStyle || '',
      profileBanner: u.profileBanner || '',
      countryFlag: u.countryFlag || '🇪🇬',
      gender: u.gender || 'male',
      ...(typeof u.age === 'number' ? { age: u.age } : {}),
      sessionId: u.sessionId || '',
      isGuest: !!u.isGuest,
      status: u.status === 'offline' ? 'online' : (u.status || 'online'),
      currentRoom: roomPresenceSelfState.get(u.id) ?? u.currentRoom ?? null,
      isBanned: !!u.isBanned,
      isMuted: !!u.isMuted,
      coins: Number(u.coins) || 0,
      ratingPoints: Number(u.ratingPoints) || 0,
      isOnline: true,
      online: true,
      ...(u.currentPage !== undefined ? { currentPage: u.currentPage } : {}),
      lastSeenMs: nowTs,
    };
  };

  const sendPresenceHeartbeat = () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const selfUser = getLatestSelf();
    if (!selfUser?.id || selfUser.status === 'offline') return;
    const nowTs = getServerNowMs();
    const payload = buildOnlinePayload(nowTs);
    rtdbUsersMap.set(selfUser.id, { ...rtdbUsersMap.get(selfUser.id), ...selfUser, isOnline: true, lastSeen: nowTs });
    if (rtdb) {
      update(ref(rtdb, `presence/${selfUser.id}`), {
        ...payload,
        lastSeen: rtdbServerTimestamp(),
      }).catch(() => {});
    }
  };

  const emitPresenceNow = () => emitPresence();
  let presenceSafetyTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    presenceSafetyTimer = null;
    emitPresenceNow();
  }, 2500);

  if (typeof fetch === 'function' && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    fetch('/api/presence')
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (res && Array.isArray(res.users)) {
          const nowTs = getServerNowMs();
          res.users.forEach((u: any) => {
            if (!u || !u.id) return;
            const flagOnline = u.isOnline === true || u.online === true;
            if (!flagOnline || u.status === 'offline') return;
            if (!rtdbUsersMap.has(u.id)) {
              rtdbUsersMap.set(u.id, {
                ...u,
                id: String(u.id),
                isOnline: true,
                lastSeen: resolveTimestampMs(u.lastSeen ?? u.lastSeenMs) || nowTs,
              } as User);
            }
          });
          emitPresenceNow();
        }
      })
      .catch(() => {});
  }

  if (rtdb && user && user.id) {
    const globalStatusRef = ref(rtdb, `presence/${user.id}`);
    const connectedRef = ref(rtdb, '.info/connected');

    try {
      unsubConnected = onValue(connectedRef, (snap) => {
        if (snap.val() === true) {
          onDisconnect(globalStatusRef).update({
            isOnline: false,
            online: false,
            status: 'offline',
            currentRoom: null,
            currentPage: null,
            lastSeen: rtdbServerTimestamp()
          }).catch(() => {});
          sendPresenceHeartbeat();
        }
      });

      unsubAll = subscribeSharedRtdbPresence((val) => {
        const nowTs = getServerNowMs();
        const selfUser = getLatestSelf();
        rtdbUsersMap.clear();
        if (val && typeof val === 'object') {
          Object.entries(val).forEach(([uid, u]: [string, any]) => {
            if (!u || typeof u !== 'object') return;
            const resolvedId = String(u.userId || u.id || uid);
            const flagOnline = u.isOnline === true || u.online === true;
            if (!flagOnline || u.status === 'offline') return;
            const seen = resolveTimestampMs(u.lastSeen ?? u.lastSeenMs) || 0;
            if (resolvedId === selfUser.id || (seen > 0 && nowTs - seen <= PRESENCE_OFFLINE_TIMEOUT_MS)) {
              rtdbUsersMap.set(resolvedId, {
                ...u,
                id: resolvedId,
                name: u.name || u.username || 'عضو شات مصر',
                username: u.username || u.name || resolvedId,
                avatar: u.avatar || '',
                isOnline: true,
                lastSeen: seen || nowTs
              } as User);
            }
          });
        }
        if (presenceSafetyTimer) {
          clearTimeout(presenceSafetyTimer);
          presenceSafetyTimer = null;
        }
        emitPresence();
      });
    } catch (e) {
      console.warn('RTDB global presence init notice:', e);
    }
  } else if (rtdb) {
    try {
      unsubAll = subscribeSharedRtdbPresence((val) => {
        const nowTs = getServerNowMs();
        rtdbUsersMap.clear();
        if (val && typeof val === 'object') {
          Object.entries(val).forEach(([uid, u]: [string, any]) => {
            if (!u || typeof u !== 'object') return;
            const resolvedId = String(u.userId || u.id || uid);
            const flagOnline = u.isOnline === true || u.online === true;
            if (!flagOnline || u.status === 'offline') return;
            const seen = resolveTimestampMs(u.lastSeen ?? u.lastSeenMs) || 0;
            if (seen > 0 && nowTs - seen <= PRESENCE_OFFLINE_TIMEOUT_MS) {
              rtdbUsersMap.set(resolvedId, {
                ...u,
                id: resolvedId,
                name: u.name || u.username || 'عضو شات مصر',
                username: u.username || u.name || resolvedId,
                avatar: u.avatar || '',
                isOnline: true,
                lastSeen: seen || nowTs
              } as User);
            }
          });
        }
        if (presenceSafetyTimer) {
          clearTimeout(presenceSafetyTimer);
          presenceSafetyTimer = null;
        }
        emitPresence();
      });
    } catch {}
  }

  let unloadHandler: (() => void) | null = null;
  let hiddenOfflineTimer: ReturnType<typeof setTimeout> | null = null;
  if (user && user.id) {
    const clearHiddenOfflineTimer = () => {
      if (hiddenOfflineTimer) {
        clearTimeout(hiddenOfflineTimer);
        hiddenOfflineTimer = null;
      }
    };
    const startForegroundTimers = () => {
      clearHiddenOfflineTimer();
      if (!heartbeatTimer) {
        heartbeatTimer = setInterval(sendPresenceHeartbeat, PRESENCE_HEARTBEAT_MS);
      }
      if (!freshnessInterval) {
        freshnessInterval = setInterval(emitPresence, 15000);
      }
    };
    const stopForegroundTimers = () => {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      if (freshnessInterval) {
        clearInterval(freshnessInterval);
        freshnessInterval = null;
      }
    };

    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      sendPresenceHeartbeat();
      startForegroundTimers();
    }

    focusOnlineHandler = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        clearHiddenOfflineTimer();
        startForegroundTimers();
        sendPresenceHeartbeat();
        emitPresence();
      }
    };
    visibilityHandler = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        // Keep presence & heartbeat alive during active WebRTC calls or brief screen lock
        if (getLocalActiveCall()) {
          sendPresenceHeartbeat();
          return;
        }
        clearHiddenOfflineTimer();
        hiddenOfflineTimer = setTimeout(() => {
          hiddenOfflineTimer = null;
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && !getLocalActiveCall()) {
            stopForegroundTimers();
            markUserPresenceOffline(user.id, roomPresenceSelfState.get(user.id)).catch(() => {});
          }
        }, 20000);
      } else if (document.visibilityState === 'visible') {
        clearHiddenOfflineTimer();
        startForegroundTimers();
        sendPresenceHeartbeat();
        emitPresence();
      }
    };
    unloadHandler = () => {
      clearHiddenOfflineTimer();
      stopForegroundTimers();
      markUserPresenceOffline(user.id, roomPresenceSelfState.get(user.id)).catch(() => {});
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', focusOnlineHandler);
      window.addEventListener('online', focusOnlineHandler);
      window.addEventListener('pagehide', unloadHandler);
      window.addEventListener('beforeunload', unloadHandler);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', visibilityHandler);
    }
  }

  return () => {
    if (presenceSafetyTimer) clearTimeout(presenceSafetyTimer);
    if (hiddenOfflineTimer) clearTimeout(hiddenOfflineTimer);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (freshnessInterval) clearInterval(freshnessInterval);
    if (visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', visibilityHandler);
    }
    if (focusOnlineHandler && typeof window !== 'undefined') {
      window.removeEventListener('focus', focusOnlineHandler);
      window.removeEventListener('online', focusOnlineHandler);
    }
    if (unloadHandler && typeof window !== 'undefined') {
      window.removeEventListener('pagehide', unloadHandler);
      window.removeEventListener('beforeunload', unloadHandler);
    }
    if (unsubConnected) unsubConnected();
    if (unsubAll) unsubAll();
    if (user && user.id) {
      if (rtdb) {
        update(ref(rtdb, `presence/${user.id}`), {
          isOnline: false,
          online: false,
          status: 'offline',
          currentRoom: null,
          currentPage: null,
          lastSeen: rtdbServerTimestamp(),
          lastSeenMs: getServerNowMs()
        }).catch(() => {});
      }
    }
  };
}

// ==========================================
// 2. REALTIME MESSAGES (Firestore ONLY with serverTimestamp, tempId, & startAfter cursor)
// ==========================================
function pickHigherMessageStatus(
  a?: Message['status'],
  b?: Message['status']
): Message['status'] {
  const rank: Record<string, number> = {
    failed: 0,
    pending_offline: 0,
    sent: 1,
    delivered: 2,
    read: 3,
    seen: 3
  };
  const ra = rank[a || 'sent'] ?? 1;
  const rb = rank[b || 'sent'] ?? 1;
  return rb >= ra ? (b || a || 'delivered') : (a || b || 'delivered');
}

function isCipherLikeText(val: unknown): boolean {
  return (
    typeof val === 'string' &&
    (val.startsWith('enc:v1:') || val.startsWith('ENC:') || val === '🔒 جاري فك التشفير...')
  );
}

function mergeTwoMessages(prev: Message | undefined, next: Message): Message {
  if (!prev) return next;
  const prevText = prev.content || prev.text || '';
  const nextText = next.content || next.text || '';
  const keepPrevPlaintext = Boolean(prevText && !isCipherLikeText(prevText) && (!nextText || isCipherLikeText(nextText)));
  const prevReplyText = prev.replyTo?.content || prev.replyTo?.text || '';
  const nextReplyText = next.replyTo?.content || next.replyTo?.text || '';
  const mergedReplyTo =
    next.replyTo && prev.replyTo && prevReplyText && !isCipherLikeText(prevReplyText) && isCipherLikeText(nextReplyText)
      ? { ...next.replyTo, content: prev.replyTo.content || prevReplyText, text: prev.replyTo.text || prevReplyText }
      : next.replyTo || prev.replyTo;
  const nextMedia = next.mediaUrl || next.imageUrl;
  const isFinalizedMedia = Boolean(nextMedia && typeof nextMedia === 'string' && !nextMedia.startsWith('blob:'));
  return {
    ...prev,
    ...next,
    ...(keepPrevPlaintext ? { content: prev.content || prevText, text: prev.text || prevText } : {}),
    ...(mergedReplyTo ? { replyTo: mergedReplyTo } : {}),
    ...(isFinalizedMedia || next.uploadProgress === undefined ? { uploadProgress: undefined } : {}),
    status: pickHigherMessageStatus(prev.status, next.status),
    reactions: next.reactions !== undefined ? next.reactions : (prev.reactions || {}),
    userReactions: next.userReactions !== undefined ? next.userReactions : (prev.userReactions || {}),
    reactionUsers: next.reactionUsers !== undefined ? next.reactionUsers : (prev.reactionUsers || {}),
    hiddenFor: { ...(prev.hiddenFor || {}), ...(next.hiddenFor || {}) },
  };
}

function mapFirestoreRoomMessage(
  roomId: string,
  docSnap: QueryDocumentSnapshot<DocumentData>
): Message {
  const data = docSnap.data({ serverTimestamps: 'estimate' }) || {};
  const createdMs =
    resolveTimestampMs(data.createdAt) ??
    resolveTimestampMs(data.timestamp) ??
    Date.now();
  const ts = resolveTimestampMs(data.timestamp) ?? createdMs;
  const msgId = String(data.id || docSnap.id);
  return {
    id: msgId,
    roomId,
    tempId: data.tempId || data.clientId || msgId,
    clientId: data.clientId || data.tempId || msgId,
    senderId: data.userId || data.senderId || 'usr_guest',
    senderName: data.userName || data.senderName || 'عضو شات مصر',
    senderAvatar: data.userAvatar || data.senderAvatar || '',
    senderRole: data.userVipTier || data.senderRole || 'member',
    senderVipBadge: data.userVipBadge || data.senderVipBadge || '',
    badges: Array.isArray(data.badges) ? data.badges : [],
    type: data.type || 'text',
    isPrivate: !!data.isPrivate || data.type === 'private',
    recipientId: data.recipientId || undefined,
    content: data.text || data.content || '',
    text: data.text || data.content || '',
    gift: data.gift || undefined,
    replyTo: data.replyTo || undefined,
    audioDuration: data.audioDuration || undefined,
    audioUrl: data.audioUrl || undefined,
    voiceUrl: data.voiceUrl || undefined,
    mediaUrl: data.mediaUrl || undefined,
    mediaType: data.mediaType || undefined,
    stickerId: data.stickerId || undefined,
    stickerEmoji: data.stickerEmoji || undefined,
    stickerLabel: data.stickerLabel || undefined,
    stickerAnimation: data.stickerAnimation || undefined,
    stickerUrl: data.stickerUrl || undefined,
    reactions: data.reactions || {},
    userReactions: data.userReactions || {},
    reactionUsers: data.reactionUsers || {},
    isHighlighted: Boolean(data.isHighlighted),
    highlightColor: data.highlightColor || undefined,
    expiresAt: data.expiresAt || undefined,
    createdAt: createdMs,
    timestamp: ts,
    status: data.status || 'sent'
  };
}

function mapRtdbRoomMessage(
  roomId: string,
  msgId: string,
  raw: Record<string, any>
): Message {
  const createdMs = resolveTimestampMs(raw.createdAt ?? raw.timestamp) ?? Date.now();
  const ts = resolveTimestampMs(raw.timestamp) ?? createdMs;
  const id = String(raw.id || msgId);
  return {
    id,
    roomId,
    tempId: raw.tempId || raw.clientId || id,
    clientId: raw.clientId || raw.tempId || id,
    senderId: String(raw.senderId || raw.userId || 'usr_guest'),
    senderName: String(raw.senderName || raw.userName || 'عضو شات مصر'),
    senderAvatar: String(raw.senderAvatar || raw.userAvatar || ''),
    senderRole: raw.senderRole || raw.userVipTier || 'member',
    senderVipBadge: raw.senderVipBadge || raw.userVipBadge || '',
    badges: Array.isArray(raw.badges) ? raw.badges : [],
    type: raw.type || 'text',
    isPrivate: !!raw.isPrivate || raw.type === 'private',
    recipientId: raw.recipientId || undefined,
    content: String(raw.content || raw.text || ''),
    text: String(raw.text || raw.content || ''),
    gift: raw.gift || undefined,
    replyTo: raw.replyTo || undefined,
    audioDuration: raw.audioDuration || undefined,
    audioUrl: raw.audioUrl || undefined,
    voiceUrl: raw.voiceUrl || undefined,
    mediaUrl: raw.mediaUrl || undefined,
    mediaType: raw.mediaType || undefined,
    stickerId: raw.stickerId || undefined,
    stickerEmoji: raw.stickerEmoji || undefined,
    stickerLabel: raw.stickerLabel || undefined,
    stickerAnimation: raw.stickerAnimation || undefined,
    stickerUrl: raw.stickerUrl || undefined,
    reactions: raw.reactions || {},
    userReactions: raw.userReactions || {},
    reactionUsers: raw.reactionUsers || {},
    isHighlighted: Boolean(raw.isHighlighted),
    highlightColor: raw.highlightColor || undefined,
    expiresAt: raw.expiresAt || undefined,
    createdAt: createdMs,
    timestamp: ts,
    status: raw.status || 'sent'
  };
}

function readDeletedIdsStorage(storageKey: string): Set<string> {
  if (typeof window === 'undefined') return new Set<string>();
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

function persistDeletedIdStorage(storageKey: string, id: string, cap = 250): void {
  if (typeof window === 'undefined' || !id) return;
  try {
    const existing = Array.from(readDeletedIdsStorage(storageKey)).filter((x) => x !== id);
    existing.push(id);
    localStorage.setItem(storageKey, JSON.stringify(existing.slice(-cap)));
  } catch {}
}

export function subscribeToRoomMessages(
  roomId: string,
  onMessages: (messages: Message[], meta?: { fromFirestore: boolean; fromCache: boolean }) => void,
  initialLimit: number = 100
): () => void {
  const localKey = `messages_room_${roomId}`;
  const deletedStorageKey = `shat_masr_deleted_room_msgs_${roomId}`;
  const deletedIds = readDeletedIdsStorage(deletedStorageKey);
  const fsMsgsMap = new Map<string, Message>();
  const rtdbMsgsMap = new Map<string, Message>();
  const localMsgsMap = new Map<string, Message>();
  const tempIdToRealId = new Map<string, string>();
  const seenFsIds = new Set<string>();
  const scopeId = `room:${roomId}`;
  let disposed = false;

  const cleanedExpiredIds = new Set<string>();

  const emitMerged = (meta: { fromFirestore: boolean; fromCache: boolean } = { fromFirestore: false, fromCache: false }) => {
    if (disposed) return;
    const combined = new Map<string, Message>();
    localMsgsMap.forEach((m, id) => {
      if (!m || !id || deletedIds.has(id) || isMsgExpired(m, PUBLIC_MESSAGE_TTL_MS)) return;
      const clientKey = m.tempId || m.clientId;
      const mappedRealId = clientKey ? tempIdToRealId.get(clientKey) : undefined;
      if (mappedRealId && (fsMsgsMap.has(mappedRealId) || rtdbMsgsMap.has(mappedRealId))) return;
      combined.set(id, mergeTwoMessages(combined.get(id), m));
    });
    rtdbMsgsMap.forEach((m, id) => {
      if (!m || !id || deletedIds.has(id) || isMsgExpired(m, PUBLIC_MESSAGE_TTL_MS)) return;
      if (m.tempId && combined.has(m.tempId) && m.tempId !== id) {
        combined.delete(m.tempId);
      }
      if (m.clientId && combined.has(m.clientId) && m.clientId !== id) {
        combined.delete(m.clientId);
      }
      combined.set(id, mergeTwoMessages(combined.get(id), m));
    });
    fsMsgsMap.forEach((m, id) => {
      if (!m || !id || deletedIds.has(id) || isMsgExpired(m, PUBLIC_MESSAGE_TTL_MS)) return;
      if (m.tempId && combined.has(m.tempId) && m.tempId !== id) {
        combined.delete(m.tempId);
      }
      if (m.clientId && combined.has(m.clientId) && m.clientId !== id) {
        combined.delete(m.clientId);
      }
      combined.set(id, mergeTwoMessages(combined.get(id), m));
    });

    const rawList = Array.from(combined.values())
      .sort((a, b) => (a.createdAt || a.timestamp || 0) - (b.createdAt || b.timestamp || 0));
    const displayList = rawList.map((m) => applyCachedMessageDecryption(m, scopeId));

    try {
      const cacheable = displayList
        .filter((m) => !isEncryptedPayload(m.content) && m.content !== '🔒 جاري فك التشفير...')
        .slice(-60);
      localStorage.setItem(localKey, JSON.stringify(cacheable));
    } catch {}
    onMessages(displayList, meta);

    const needsAsyncDecrypt = rawList.some(
      (m) =>
        isEncryptedPayload(m.content) ||
        isEncryptedPayload(m.text) ||
        isEncryptedPayload(m.replyTo?.content) ||
        isEncryptedPayload(m.replyTo?.text)
    );
    if (needsAsyncDecrypt) {
      decryptMessageList(rawList, scopeId)
        .then(({ resolvedAny }) => {
          if (resolvedAny && !disposed) {
            emitMerged(meta);
          }
        })
        .catch(() => {});
    }
  };

  try {
    const saved = localStorage.getItem(localKey);
    const parsed: Message[] = saved ? JSON.parse(saved) : [];
    parsed.forEach((m) => {
      if (m && m.id && !isMsgExpired(m, PUBLIC_MESSAGE_TTL_MS)) {
        localMsgsMap.set(m.id, m);
      }
    });
  } catch {}
  emitMerged();

  let rtdbUnsub: (() => void) | null = null;
  if (rtdb) {
    try {
      const roomRtdbQ = rtdbQuery(
        ref(rtdb, `messages/${roomId}`),
        orderByChild('timestamp'),
        limitToLast(initialLimit)
      );
      rtdbUnsub = onValue(
        roomRtdbQ,
        (snap) => {
          const val = snap.val();
          rtdbMsgsMap.clear();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([mId, raw]: [string, any]) => {
              if (!raw || typeof raw !== 'object') return;
              const msgItem = mapRtdbRoomMessage(roomId, mId, raw);
              if (deletedIds.has(msgItem.id) || isMsgExpired(msgItem, PUBLIC_MESSAGE_TTL_MS)) return;
              if (msgItem.tempId) {
                tempIdToRealId.set(msgItem.tempId, msgItem.id);
                localMsgsMap.delete(msgItem.tempId);
              }
              if (msgItem.clientId && msgItem.clientId !== msgItem.tempId) {
                tempIdToRealId.set(msgItem.clientId, msgItem.id);
                localMsgsMap.delete(msgItem.clientId);
              }
              rtdbMsgsMap.set(msgItem.id, msgItem);
            });
          }
          emitMerged();
        },
        () => {}
      );
    } catch {}
  }

  let firestoreUnsub: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const messagesRef = collection(db, 'rooms', roomId, 'messages');
      const q = query(messagesRef, orderBy('createdAt', 'desc'), limit(initialLimit));

      firestoreUnsub = onSnapshot(
        q,
        (snapshot) => {
          const nextIds = new Set<string>();
          fsMsgsMap.clear();

          // Reverse descending server docs so chronological oldest -> newest order
          const orderedDocs = [...snapshot.docs].reverse();
          let oldestServerTs = Infinity;

          orderedDocs.forEach((docSnap) => {
            const msgItem = mapFirestoreRoomMessage(roomId, docSnap);
            if (deletedIds.has(msgItem.id)) return;
            if (isMsgExpired(msgItem, PUBLIC_MESSAGE_TTL_MS)) {
              localMsgsMap.delete(msgItem.id);
              rtdbMsgsMap.delete(msgItem.id);
              return;
            }
            nextIds.add(msgItem.id);
            seenFsIds.add(msgItem.id);
            const itemTs = msgItem.createdAt || msgItem.timestamp || 0;
            if (itemTs > 0 && itemTs < oldestServerTs) oldestServerTs = itemTs;
            if (msgItem.tempId) {
              tempIdToRealId.set(msgItem.tempId, msgItem.id);
              localMsgsMap.delete(msgItem.tempId);
            }
            if (msgItem.clientId && msgItem.clientId !== msgItem.tempId) {
              tempIdToRealId.set(msgItem.clientId, msgItem.id);
              localMsgsMap.delete(msgItem.clientId);
            }
            fsMsgsMap.set(msgItem.id, msgItem);
          });

          if (!snapshot.metadata.fromCache) {
            const nowMs = getServerNowMs();
            Array.from(seenFsIds).forEach((prevId) => {
              if (!nextIds.has(prevId) && snapshot.docs.length < initialLimit) {
                seenFsIds.delete(prevId);
                localMsgsMap.delete(prevId);
              }
            });
            Array.from(localMsgsMap.entries()).forEach(([localId, localMsg]) => {
              if (nextIds.has(localId)) return;
              if (localMsg.status === 'pending_offline' || localMsg.status === 'failed') return;
              const localTs = localMsg.createdAt || localMsg.timestamp || 0;
              const isRecentInFlight = localTs > 0 && nowMs - localTs < 12000;
              if (isRecentInFlight) return;
              if (snapshot.docs.length < initialLimit || localTs >= oldestServerTs) {
                localMsgsMap.delete(localId);
              }
            });
          }

          emitMerged({ fromFirestore: true, fromCache: snapshot.metadata.fromCache });
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `rooms/${roomId}/messages`);
        }
      );
    } catch (e) {
      console.warn('Firestore room messages listener error:', e);
    }
  }

  const applyDeletedRoomMsg = (targetId: string) => {
    if (!targetId) return;
    deletedIds.add(targetId);
    persistDeletedIdStorage(deletedStorageKey, targetId);
    localMsgsMap.delete(targetId);
    rtdbMsgsMap.delete(targetId);
    fsMsgsMap.delete(targetId);
    seenFsIds.delete(targetId);
    emitMerged();
  };

  const handleBroadcast = (e: MessageEvent) => {
    if (e.data?.roomId !== roomId) return;
    if (e.data?.type === 'REALTIME_NEW_MESSAGE' && e.data.message?.id) {
      if (deletedIds.has(e.data.message.id)) return;
      localMsgsMap.set(e.data.message.id, e.data.message);
      emitMerged();
    } else if (e.data?.type === 'ROOM_MESSAGE_DELETED' && e.data.messageId) {
      applyDeletedRoomMsg(String(e.data.messageId));
    } else if (e.data?.type === 'MESSAGE_REACTION_UPDATE' && e.data.updatedMessage?.id) {
      const m = e.data.updatedMessage;
      if (deletedIds.has(m.id)) return;
      localMsgsMap.set(m.id, m);
      if (rtdbMsgsMap.has(m.id)) rtdbMsgsMap.set(m.id, mergeTwoMessages(rtdbMsgsMap.get(m.id), m));
      if (fsMsgsMap.has(m.id)) fsMsgsMap.set(m.id, mergeTwoMessages(fsMsgsMap.get(m.id), m));
      emitMerged();
    } else if (e.data?.type === 'ROOM_MESSAGES_READ_UPDATE' && Array.isArray(e.data.messageIds)) {
      const idSet = new Set<string>(e.data.messageIds);
      [localMsgsMap, rtdbMsgsMap, fsMsgsMap].forEach((source) => {
        source.forEach((m, id) => {
          if (idSet.has(id) && m.status !== 'read' && m.status !== 'seen') {
            source.set(id, { ...m, status: 'seen' });
          }
        });
      });
      emitMerged();
    }
  };

  const handleLocalSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (detail?.type === 'ROOM_MESSAGE_DELETED' && detail?.roomId === roomId && detail?.messageId) {
      applyDeletedRoomMsg(String(detail.messageId));
    } else if (detail?.type === 'MESSAGE_REACTION_UPDATE' && detail?.roomId === roomId && detail?.updatedMessage?.id) {
      const m = detail.updatedMessage as Message;
      if (deletedIds.has(m.id)) return;
      localMsgsMap.set(m.id, mergeTwoMessages(localMsgsMap.get(m.id), m));
      if (rtdbMsgsMap.has(m.id)) rtdbMsgsMap.set(m.id, mergeTwoMessages(rtdbMsgsMap.get(m.id), m));
      if (fsMsgsMap.has(m.id)) fsMsgsMap.set(m.id, mergeTwoMessages(fsMsgsMap.get(m.id), m));
      emitMerged();
    }
  };

  liveChatBus?.addEventListener('message', handleBroadcast);
  if (typeof window !== 'undefined') {
    window.addEventListener('shat_masr_sync_event', handleLocalSync);
  }
  return () => {
    disposed = true;
    if (rtdbUnsub) rtdbUnsub();
    if (firestoreUnsub) firestoreUnsub();
    liveChatBus?.removeEventListener('message', handleBroadcast);
    if (typeof window !== 'undefined') {
      window.removeEventListener('shat_masr_sync_event', handleLocalSync);
    }
  };
}

export function subscribeToRoomPublicMessageCount(
  roomId: string,
  onCount: (count: number) => void
): () => void {
  if (!roomId || !db || isFirestoreQuotaExceeded) return () => {};
  const firestoreDb = db;
  let disposed = false;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let lastCount = -1;

  const refreshCount = async () => {
    if (disposed || isFirestoreQuotaExceeded) return;
    try {
      const colRef = collection(firestoreDb, 'rooms', roomId, 'messages');
      const [totalSnap, systemSnap] = await Promise.all([
        getCountFromServer(colRef),
        getCountFromServer(query(colRef, where('type', 'in', ['join', 'system_welcome'])))
      ]);
      if (disposed) return;
      const total = Number(totalSnap.data().count) || 0;
      const systemCount = Number(systemSnap.data().count) || 0;
      const publicCount = Math.max(0, total - systemCount);
      if (publicCount !== lastCount) {
        lastCount = publicCount;
        onCount(publicCount);
      }
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        handleFirestoreError(err, OperationType.LIST, `rooms/${roomId}/messages/count`);
      }
    }
  };

  const scheduleRefresh = (delayMs = 200) => {
    if (disposed || isFirestoreQuotaExceeded) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void refreshCount();
    }, delayMs);
  };

  void refreshCount();

  let unsubLatest: (() => void) | null = null;
  if (!isFirestoreQuotaExceeded) {
    try {
      const latestQ = query(
        collection(firestoreDb, 'rooms', roomId, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(1)
      );
      unsubLatest = onSnapshot(
        latestQ,
        (snap) => {
          if (!snap.metadata.fromCache) {
            scheduleRefresh(150);
          }
        },
        (err) => {
          if (isQuotaExhaustedError(err)) {
            handleFirestoreError(err, OperationType.LIST, `rooms/${roomId}/messages`);
          }
        }
      );
    } catch {}
  }

  const unsubPurge = realtimeSocket.subscribeToRoomPurged(roomId, () => {
    lastCount = 0;
    onCount(0);
    scheduleRefresh(100);
  });
  const unsubDelete = realtimeSocket.subscribeToRoomMessageDeleted(roomId, () => {
    scheduleRefresh(150);
  });


  return () => {
    disposed = true;
    if (debounceTimer) clearTimeout(debounceTimer);
    if (unsubLatest) unsubLatest();
    unsubPurge();
    unsubDelete();
  };
}

// Send Real Message to RTDB (`messages/{roomId}`) & Firestore (`rooms/{roomId}/messages`) with AES-256-GCM encryption
export async function sendFirestoreMessage(
  roomId: string,
  message: Partial<Message>
): Promise<Message> {
  const uid = sanitizeTextPayload(message.senderId || currentAuthUid || 'usr_guest', 160) || 'usr_guest';
  const isPrivateMsg = !!message.isPrivate || message.type === 'private';
  const deviceNow = getServerNowMs();
  const tempId = message.tempId || message.clientId || message.id || `msg_${deviceNow}_${Math.random().toString(36).substring(2, 8)}`;
  const msgId = message.id || tempId;
  const plainText = sanitizeTextPayload(message.content || message.text || '', 1400);
  const safeSenderName = sanitizeTextPayload(message.senderName || 'عضو شات مصر', 120) || 'عضو شات مصر';
  const safeAvatar = sanitizeSafeMediaUrl(message.senderAvatar) || '';
  const safeAudioUrl = sanitizeSafeMediaUrl(message.audioUrl);
  const safeVoiceUrl = sanitizeSafeMediaUrl(message.voiceUrl);
  const safeMediaUrl = sanitizeSafeMediaUrl(message.mediaUrl);
  const safeStickerUrl = sanitizeSafeMediaUrl(message.stickerUrl);
  const sanitizedReplyTo = message.replyTo
    ? {
        ...message.replyTo,
        senderName: sanitizeTextPayload(message.replyTo.senderName || '', 120),
        content: sanitizeTextPayload(message.replyTo.content || message.replyTo.text || '', 400),
        text: sanitizeTextPayload(message.replyTo.text || message.replyTo.content || '', 400),
      }
    : undefined;

  const newMsg: Message = {
    id: msgId,
    tempId,
    clientId: tempId,
    roomId,
    senderId: uid,
    senderName: safeSenderName,
    senderAvatar: safeAvatar,
    senderRole: message.senderRole || 'member',
    senderVipBadge: message.senderVipBadge || '',
    badges: message.badges || [],
    type: message.type || 'text',
    isPrivate: isPrivateMsg,
    recipientId: message.recipientId,
    content: plainText,
    text: plainText,
    gift: message.gift,
    replyTo: sanitizedReplyTo,
    audioDuration: message.audioDuration,
    audioUrl: safeAudioUrl,
    voiceUrl: safeVoiceUrl,
    mediaUrl: safeMediaUrl,
    mediaType: message.mediaType,
    stickerId: message.stickerId,
    stickerEmoji: message.stickerEmoji,
    stickerLabel: message.stickerLabel,
    stickerAnimation: message.stickerAnimation,
    stickerUrl: safeStickerUrl,
    reactions: message.reactions || {},
    userReactions: message.userReactions || {},
    reactionUsers: message.reactionUsers || {},
    isHighlighted: message.isHighlighted ? true : undefined,
    highlightColor: message.highlightColor,
    expiresAt: deviceNow + PUBLIC_MESSAGE_TTL_MS,
    createdAt: deviceNow,
    timestamp: deviceNow,
    status: message.status || 'sent'
  };

  // 1. Save plaintext to local storage for 0ms optimistic UI
  const localKey = `messages_room_${roomId}`;
  try {
    const saved = localStorage.getItem(localKey);
    const list: Message[] = saved ? JSON.parse(saved) : [];
    if (!list.some((m) => m.id === newMsg.id || (m.tempId && m.tempId === tempId))) {
      list.push(newMsg);
      localStorage.setItem(localKey, JSON.stringify(list.slice(-60)));
    }
  } catch {}

  // 2. Broadcast across tabs
  liveChatBus?.postMessage({
    type: 'REALTIME_NEW_MESSAGE',
    roomId,
    message: newMsg
  });

  // 3. Encrypt message payload via AES-256-GCM before storing in RTDB & Firestore
  const scopeId = `room:${roomId}`;
  const isSystemMsg = newMsg.type === 'system_welcome' || newMsg.type === 'join';
  const dbText =
    plainText && !isSystemMsg
      ? await encryptChatText(plainText, scopeId)
      : plainText;
  let dbReplyTo = sanitizedReplyTo
    ? (JSON.parse(JSON.stringify(sanitizedReplyTo)) as typeof sanitizedReplyTo)
    : null;
  if (dbReplyTo && (dbReplyTo.content || dbReplyTo.text)) {
    const encReplyText = await encryptChatText(dbReplyTo.content || dbReplyTo.text || '', scopeId);
    dbReplyTo = {
      ...dbReplyTo,
      content: encReplyText,
      text: encReplyText,
    };
  }

  // 4. Persist encrypted message to Realtime Database and track the durable write.
  // A local optimistic message must never be reported as sent unless at least one
  // remote Firebase store confirms the write.
  let rtdbSucceeded = false;
  let rtdbErr: unknown = null;
  let firestoreSucceeded = false;
  if (rtdb) {
    const rtdbMsgPayload = JSON.parse(
      JSON.stringify({
        id: msgId,
        roomId,
        tempId,
        clientId: tempId,
        text: dbText.slice(0, 4000),
        content: dbText.slice(0, 4000),
        userId: uid,
        senderId: uid,
        userName: safeSenderName,
        senderName: safeSenderName,
        userAvatar: safeAvatar,
        senderAvatar: safeAvatar,
        userVipTier: newMsg.senderRole,
        senderRole: newMsg.senderRole,
        userVipBadge: newMsg.senderVipBadge,
        senderVipBadge: newMsg.senderVipBadge,
        badges: newMsg.badges || [],
        type: newMsg.type,
        isPrivate: isPrivateMsg,
        recipientId: newMsg.recipientId || null,
        gift: newMsg.gift || null,
        replyTo: dbReplyTo,
        audioDuration: newMsg.audioDuration || null,
        audioUrl: newMsg.audioUrl || null,
        voiceUrl: newMsg.voiceUrl || null,
        mediaUrl: newMsg.mediaUrl || null,
        mediaType: newMsg.mediaType || null,
        stickerId: newMsg.stickerId || null,
        stickerEmoji: newMsg.stickerEmoji || null,
        stickerLabel: newMsg.stickerLabel || null,
        stickerAnimation: newMsg.stickerAnimation || null,
        stickerUrl: newMsg.stickerUrl || null,
        reactions: newMsg.reactions || {},
        userReactions: newMsg.userReactions || {},
        reactionUsers: newMsg.reactionUsers || {},
        isHighlighted: Boolean(newMsg.isHighlighted),
        highlightColor: newMsg.highlightColor || null,
        expiresAt: newMsg.expiresAt,
        status: 'sent',
        timestamp: newMsg.timestamp,
        createdAt: newMsg.createdAt,
      })
    );
    try {
      await set(ref(rtdb, `messages/${roomId}/${msgId}`), rtdbMsgPayload);
      rtdbSucceeded = true;
    } catch (err) {
      rtdbErr = err;
      console.warn('[Chat] Realtime Database message write failed:', err);
    }
  }

  // 5. Persist encrypted message to Firestore `rooms/{roomId}/messages/{msgId}`
  if (db) {
    const msgDocRef = doc(db, 'rooms', roomId, 'messages', msgId);
    try {
      await setDoc(
        msgDocRef,
        {
          id: msgId,
          roomId,
          tempId,
          clientId: tempId,
          text: dbText.slice(0, 2500),
          content: dbText.slice(0, 2500),
          userId: uid,
          senderId: uid,
          userName: safeSenderName,
          senderName: safeSenderName,
          userAvatar: safeAvatar,
          senderAvatar: safeAvatar,
          userVipTier: newMsg.senderRole,
          senderRole: newMsg.senderRole,
          userVipBadge: newMsg.senderVipBadge,
          senderVipBadge: newMsg.senderVipBadge,
          badges: newMsg.badges || [],
          type: newMsg.type,
          isPrivate: isPrivateMsg,
          recipientId: newMsg.recipientId || null,
          gift: newMsg.gift || null,
          replyTo: dbReplyTo,
          audioDuration: newMsg.audioDuration || null,
          audioUrl: newMsg.audioUrl || null,
          voiceUrl: newMsg.voiceUrl || null,
          mediaUrl: newMsg.mediaUrl || null,
          mediaType: newMsg.mediaType || null,
          stickerId: newMsg.stickerId || null,
          stickerEmoji: newMsg.stickerEmoji || null,
          stickerLabel: newMsg.stickerLabel || null,
          stickerAnimation: newMsg.stickerAnimation || null,
          stickerUrl: newMsg.stickerUrl || null,
          reactions: newMsg.reactions || {},
          userReactions: newMsg.userReactions || {},
          reactionUsers: newMsg.reactionUsers || {},
          isHighlighted: Boolean(newMsg.isHighlighted),
          highlightColor: newMsg.highlightColor || null,
          expiresAt: newMsg.expiresAt,
          status: 'sent',
          timestamp: newMsg.timestamp,
          createdAt: serverTimestamp()
        },
        { merge: true }
      );
      firestoreSucceeded = true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${roomId}/messages/${msgId}`);
      if (!rtdbSucceeded) throw err;
      console.warn('[Chat] Firestore message write failed; Realtime Database copy was saved:', err);
    }
  }

  if (!rtdbSucceeded && !firestoreSucceeded) {
    // Keep the local cache honest as well: optimistic messages must not survive
    // a failed remote write with a misleading "sent" status.
    try {
      const saved = localStorage.getItem(localKey);
      const list: Message[] = saved ? JSON.parse(saved) : [];
      const failedList = list.map((item) =>
        item.id === msgId || (item.tempId && item.tempId === tempId)
          ? { ...item, status: 'failed' }
          : item
      );
      localStorage.setItem(localKey, JSON.stringify(failedList.slice(-60)));
    } catch {}
    throw rtdbErr || new Error('تعذر حفظ الرسالة في Firebase. تحقق من الاتصال والصلاحيات ثم أعد المحاولة.');
  }

  if (!isSystemMsg && !isPrivateMsg) {
    const previewContent =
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
        : plainText;
    if (previewContent) {
      const plainLastSummary = {
        senderName: safeSenderName,
        content: previewContent.slice(0, 120),
        type: newMsg.type,
        timestamp: newMsg.timestamp
      };
      liveChatBus?.postMessage({
        type: 'ROOM_LAST_MESSAGE_UPDATED',
        roomId,
        lastMessage: plainLastSummary
      });

      const encPreviewContent = await encryptChatText(previewContent.slice(0, 120), scopeId);
      const encryptedLastSummary = {
        senderName: safeSenderName,
        content: encPreviewContent,
        type: newMsg.type,
        timestamp: newMsg.timestamp
      };
      if (rtdb) {
        set(ref(rtdb, `room_last_messages/${roomId}`), encryptedLastSummary).catch(() => {});
      }
      if (db) {
        setDoc(
          doc(db, 'rooms', roomId),
          {
            roomId,
            lastMessage: encryptedLastSummary,
            updatedAt: Date.now()
          },
          { merge: true }
        ).catch(() => {});
      }
    }
  }

  return { ...newMsg, status: 'sent' };
}

// ==========================================
// 3. USER PROFILE & ADMIN MEMBER SYNCHRONIZATION (Firestore ONLY + RTDB presence join)
// ==========================================

export function subscribeToUserProfile(
  userId: string,
  onUpdate: (user: Partial<User>) => void
): () => void {
  let unsubFirestore: (() => void) | null = null;
  let unsubRtdbProfile: (() => void) | null = null;
  let unsubRtdbRootUser: (() => void) | null = null;
  let unsubRtdbRank: (() => void) | null = null;

  const extractRankFields = (val: any): Partial<User> => {
    const patch: Partial<User> = {};
    if (val.role !== undefined) patch.role = val.role;
    if (val.rank !== undefined) patch.rank = val.rank;
    if (val.vipBadge !== undefined) patch.vipBadge = val.vipBadge;
    if (val.nameColor !== undefined) patch.nameColor = val.nameColor;
    if (val.frameStyle !== undefined) patch.frameStyle = val.frameStyle;
    if (val.vipStartedAt !== undefined) patch.vipStartedAt = Number(val.vipStartedAt);
    if (val.vipExpiresAt !== undefined) patch.vipExpiresAt = Number(val.vipExpiresAt);
    if (val.vipDurationDays !== undefined) patch.vipDurationDays = Number(val.vipDurationDays);
    if (val.verified !== undefined) patch.verified = Boolean(val.verified);
    if (val.isBanned !== undefined) patch.isBanned = Boolean(val.isBanned);
    if (val.bannedUntil !== undefined) patch.bannedUntil = val.bannedUntil;
    if (val.banReason !== undefined) patch.banReason = val.banReason;
    if (val.isMuted !== undefined) patch.isMuted = Boolean(val.isMuted);
    if (val.mutedUntil !== undefined) patch.mutedUntil = val.mutedUntil;
    if (val.kickedAt !== undefined) patch.kickedAt = Number(val.kickedAt);
    if (val.kickReason !== undefined) patch.kickReason = val.kickReason;
    if (val.coins !== undefined) patch.coins = Number(val.coins);
    return patch;
  };

  if (db && userId && !isFirestoreQuotaExceeded) {
    try {
      const userDocRef = doc(db, 'users', userId);
      unsubFirestore = onSnapshot(
        userDocRef,
        (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data({ serverTimestamps: 'estimate' }) || {};
            onUpdate({
              ...data,
              id: docSnap.id,
              lastSeen: resolveTimestampMs(data.lastSeenMs ?? data.lastSeen),
            } as Partial<User>);
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, `users/${userId}`);
        }
      );
    } catch {}
  }

  if (rtdb && userId) {
    try {
      unsubRtdbProfile = onValue(
        ref(rtdb, `users/${userId}/live_profile`),
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            onUpdate({
              ...val,
              id: userId,
            } as Partial<User>);
          }
        },
        () => {}
      );
    } catch {}
    try {
      unsubRtdbRootUser = onValue(
        ref(rtdb, `users/${userId}`),
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            const rankPatch = extractRankFields(val);
            if (Object.keys(rankPatch).length > 0) {
              onUpdate({ ...rankPatch, id: userId });
            }
          }
        },
        () => {}
      );
    } catch {}
    try {
      unsubRtdbRank = onValue(
        ref(rtdb, `app_config/user_ranks/${userId}`),
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            const rankPatch = extractRankFields(val);
            if (Object.keys(rankPatch).length > 0) {
              onUpdate({ ...rankPatch, id: userId });
              if (currentAuthUid === userId && rtdb) {
                const selfMirror = {
                  ...rankPatch,
                  updatedAt: Number(val.updatedAt) || getServerNowMs(),
                };
                update(ref(rtdb, `users/${userId}/live_profile`), selfMirror).catch(() => {});
                update(ref(rtdb, `users/${userId}`), selfMirror).catch(() => {});
              }
            }
          }
        },
        () => {}
      );
    } catch {}
  }

  const handleBroadcast = (e: MessageEvent) => {
    if (e.data?.type === 'USER_PROFILE_SYNC' && e.data.userId === userId) {
      onUpdate(e.data.user);
    }
  };
  liveChatBus?.addEventListener('message', handleBroadcast);

  return () => {
    if (unsubFirestore) unsubFirestore();
    if (unsubRtdbProfile) unsubRtdbProfile();
    if (unsubRtdbRootUser) unsubRtdbRootUser();
    if (unsubRtdbRank) unsubRtdbRank();
    liveChatBus?.removeEventListener('message', handleBroadcast);
  };
}

function readSavedCustomProfile(uid: string): {
  name?: string;
  avatar?: string;
  hasCustomName?: boolean;
  hasCustomAvatar?: boolean;
  googleDisplayName?: string;
  googlePhotoURL?: string;
} | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = localStorage.getItem(`shat_masr_custom_profile_${uid}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveCustomProfileOverrides(user: Partial<User> & { id?: string }): void {
  if (typeof window === 'undefined' || !user?.id) return;
  try {
    const prev = readSavedCustomProfile(user.id) || {};
    const next = sanitizeUserForStorage({
      ...prev,
      ...(user.name ? { name: user.name } : {}),
      ...(user.avatar ? { avatar: user.avatar } : {}),
      ...(typeof user.hasCustomName === 'boolean' ? { hasCustomName: user.hasCustomName } : {}),
      ...(typeof user.hasCustomAvatar === 'boolean' ? { hasCustomAvatar: user.hasCustomAvatar } : {}),
      ...(user.googleDisplayName !== undefined ? { googleDisplayName: user.googleDisplayName } : {}),
      ...(user.googlePhotoURL !== undefined ? { googlePhotoURL: user.googlePhotoURL } : {}),
    });
    localStorage.setItem(`shat_masr_custom_profile_${user.id}`, JSON.stringify(next));
  } catch {}
}

function isGoogleAuthenticatedRecord(docId: string, data: Record<string, any>): boolean {
  if (!data) return false;
  if (data.authProvider === 'google') return true;
  if (data.authProvider === 'guest' || data.isGuest === true || data.role === 'guest') return false;
  const role = String(data.role || '');
  if (
    role === 'owner' ||
    role === 'admin' ||
    role === 'vip_diamond' ||
    role === 'vip_gold' ||
    role === 'vip_silver' ||
    role === 'vip_bronze'
  ) {
    return true;
  }
  if (data.isEmailVerified === true || Boolean(data.googleDisplayName) || Boolean(data.googlePhotoURL)) {
    return true;
  }
  const cleanId = String(docId || '');
  if (role === 'member' && cleanId && !cleanId.startsWith('guest_') && !cleanId.startsWith('usr_')) {
    return true;
  }
  return false;
}

export async function syncPrivateUserPII(
  userId: string,
  pii: { email?: string; phoneNumber?: string }
): Promise<void> {
  if (!db || !userId) return;
  const cleanEmail = (pii.email || '').trim();
  const cleanPhone = (pii.phoneNumber || '').trim();
  if (!cleanEmail && !cleanPhone) return;
  try {
    await setDoc(
      doc(db, 'users', userId, 'private', 'pii'),
      {
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(cleanPhone ? { phoneNumber: cleanPhone } : {}),
        updatedAt: getServerNowMs(),
      },
      { merge: true }
    );
  } catch {}
}

// Sync/Save User Profile in Firestore `users/{user.id}` (PII-free) and owner-only `private/pii`
export async function syncUserProfileToFirebase(user: User): Promise<void> {
  const nowTs = getServerNowMs();
  const savedCustom = readSavedCustomProfile(user.id);
  const inferredCustomName =
    Boolean(user.hasCustomName || savedCustom?.hasCustomName) ||
    Boolean(
      user.googleDisplayName &&
        user.name &&
        user.name.trim() !== user.googleDisplayName.trim() &&
        !user.name.startsWith('زائر_')
    );
  const inferredCustomAvatar =
    Boolean(user.hasCustomAvatar || savedCustom?.hasCustomAvatar) ||
    Boolean(
      user.googlePhotoURL &&
        user.avatar &&
        user.avatar.trim() !== user.googlePhotoURL.trim()
    );

  const isOwnerEmail =
    auth?.currentUser?.emailVerified === true &&
    ((user.email || '').toLowerCase().trim() === PRIMARY_OWNER_EMAIL.toLowerCase() ||
      (auth?.currentUser?.email || '').toLowerCase().trim() === PRIMARY_OWNER_EMAIL.toLowerCase());
  const isGoogleAuthed =
    isOwnerEmail ||
    user.authProvider === 'google' ||
    Boolean(user.email || user.isEmailVerified || user.googleDisplayName || auth?.currentUser?.providerData?.some((p) => p.providerId === 'google.com'));

  const resolvedAuthProvider: 'google' | 'guest' | 'phone' = isGoogleAuthed
    ? 'google'
    : user.isPhoneVerified
    ? 'phone'
    : 'guest';

  const resolvedRole = isOwnerEmail
    ? 'owner'
    : isGoogleAuthed
    ? user.role && user.role !== 'guest'
      ? user.role
      : 'member'
    : 'guest';

  const profilePayload = {
    id: user.id,
    name: user.name,
    username: user.username,
    avatar: user.avatar,
    bio: user.bio,
    country: user.country,
    countryFlag: user.countryFlag,
    gender: user.gender || 'male',
    ...(typeof user.age === 'number' ? { age: user.age } : {}),
    role: resolvedRole,
    authProvider: resolvedAuthProvider,
    roomsCreatedCount: Number(user.roomsCreatedCount) || 0,
    vipBadge: resolvedRole === 'guest' ? '' : user.vipBadge || '',
    verified: Boolean((user.verified || resolvedRole === 'owner') && isGoogleAuthed),
    zodiacSign: user.zodiacSign || '',
    profileVisitsCount: Number(user.profileVisitsCount) || 0,
    xp: Number(user.xp) || 0,
    level: Number(user.level) || 1,
    dataSaverMode: Boolean(user.dataSaverMode),
    muteJoinNotices: Boolean(user.muteJoinNotices),
    fontPreference: user.fontPreference || 'cairo',
    chatWallpaper: user.chatWallpaper || '',
    unlockedWallpapers: Array.isArray(user.unlockedWallpapers) ? user.unlockedWallpapers : [],
    ...(user.notificationPrefs ? { notificationPrefs: user.notificationPrefs } : {}),
    coins: user.coins,
    earningsEgp: user.earningsEgp,
    earningsUsd: user.earningsUsd,
    badges: resolvedRole === 'guest' ? [] : user.badges || [],
    ratingPoints: user.ratingPoints || 0,
    isBanned: Boolean(user.isBanned),
    bannedUntil: user.bannedUntil ?? null,
    banReason: user.banReason || '',
    isMuted: Boolean(user.isMuted),
    frameStyle: user.frameStyle || '',
    profileBanner: user.profileBanner || '',
    favoriteMusicUrl: user.favoriteMusicUrl || '',
    status: user.status || 'online',
    sessionId: user.sessionId || '',
    isGuest: !isGoogleAuthed,
    hasCustomName: inferredCustomName,
    hasCustomAvatar: inferredCustomAvatar,
    ...(user.googleDisplayName ? { googleDisplayName: user.googleDisplayName } : {}),
    ...(user.googlePhotoURL ? { googlePhotoURL: user.googlePhotoURL } : {}),
    updatedAt: nowTs
  };

  let firestoreSaved = false;
  let realtimeProfileSaved = false;

  if (rtdb && user.id) {
    const safeName = sanitizeTextPayload(profilePayload.name || profilePayload.username || 'عضو شات مصر', 120) || 'عضو شات مصر';
    const safeAvatar = sanitizeSafeMediaUrl(profilePayload.avatar) || '';
    const safeBanner = sanitizeSafeMediaUrl(profilePayload.profileBanner) || '';
    const safeMusic = sanitizeSafeMediaUrl(profilePayload.favoriteMusicUrl) || '';
    const safeBio = sanitizeTextPayload(profilePayload.bio || '', 600);

    const safeRtdbProfile = buildSafePublicRtdbProfile({
      ...profilePayload,
      name: safeName,
      username: sanitizeTextPayload(profilePayload.username || safeName, 64) || safeName,
      avatar: safeAvatar,
      photoURL: safeAvatar,
      image: safeAvatar,
      bio: safeBio,
      profileBanner: safeBanner,
      favoriteMusicUrl: safeMusic,
      isOnline: profilePayload.status !== 'offline',
      lastSeen: nowTs,
      lastSeenMs: nowTs,
    });

    const rtdbWrites: Promise<unknown>[] = [
      update(ref(rtdb, `users/${user.id}/live_profile`), safeRtdbProfile),
      update(ref(rtdb, `presence/${user.id}`), {
        userId: user.id,
        username: safeName,
        name: safeName,
        avatar: safeAvatar,
        role: profilePayload.role,
        vipBadge: profilePayload.vipBadge,
        countryFlag: profilePayload.countryFlag,
        status: profilePayload.status === 'offline' ? 'online' : profilePayload.status,
        gender: profilePayload.gender,
        isOnline: profilePayload.status !== 'offline',
        isBanned: profilePayload.isBanned,
        isMuted: profilePayload.isMuted,
        coins: profilePayload.coins,
        lastSeen: rtdbServerTimestamp(),
        lastSeenMs: nowTs
      }),
      update(ref(rtdb, `global_presence/${user.id}`), {
        uid: user.id,
        id: user.id,
        name: safeName,
        username: safeName,
        avatar: safeAvatar,
        role: profilePayload.role,
        vipBadge: profilePayload.vipBadge,
        frameStyle: profilePayload.frameStyle || '',
        countryFlag: profilePayload.countryFlag || '',
        status: profilePayload.status === 'offline' ? 'online' : profilePayload.status,
        isOnline: profilePayload.status !== 'offline',
        lastSeen: rtdbServerTimestamp(),
        lastSeenMs: nowTs
      })
    ];
    if (currentAuthUid === user.id) {
      rtdbWrites.push(update(ref(rtdb, `users/${user.id}`), safeRtdbProfile));
    }
    const rtdbResults = await Promise.allSettled(rtdbWrites);
    realtimeProfileSaved = rtdbResults[0]?.status === 'fulfilled';
    rtdbResults.forEach((result, index) => {
      if (result.status === 'rejected') {
        console.warn(`RTDB user profile mirror write ${index + 1} failed:`, result.reason);
      }
    });
  }

  if (db && user.id && !isFirestoreQuotaExceeded) {
    try {
      await setDoc(doc(db, 'users', user.id), profilePayload, { merge: true });
      firestoreSaved = true;
      if (user.email || user.phoneNumber) {
        await syncPrivateUserPII(user.id, { email: user.email, phoneNumber: user.phoneNumber });
      }
    } catch (error) {
      console.warn('Firestore user profile sync error:', error);
    }
  }

  if (!firestoreSaved && !realtimeProfileSaved) {
    throw new Error('تعذر حفظ الملف الشخصي على Firebase. لم يتم تأكيد المزامنة مع السيرفر.');
  }

  // Local cache and cross-tab notifications happen only after a remote write is confirmed.
  saveCustomProfileOverrides({
    id: user.id,
    name: user.name,
    avatar: user.avatar,
    hasCustomName: inferredCustomName,
    hasCustomAvatar: inferredCustomAvatar,
    googleDisplayName: user.googleDisplayName,
    googlePhotoURL: user.googlePhotoURL,
  });
  saveCompactUserToStorage({
    ...user,
    role: resolvedRole,
    authProvider: resolvedAuthProvider,
    isGuest: !isGoogleAuthed,
    hasCustomName: inferredCustomName,
    hasCustomAvatar: inferredCustomAvatar,
  });
  liveChatBus?.postMessage({
    type: 'USER_PROFILE_SYNC',
    userId: user.id,
    user: profilePayload
  });
}

export async function updateUserActivityStatus(
  userId: string,
  status: User['status']
): Promise<boolean> {
  if (!userId) return false;
  const normalizedStatus: User['status'] = status || 'online';

  try {
    const raw = localStorage.getItem('arab_chat_user');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!parsed.id || parsed.id === userId) {
        parsed.status = normalizedStatus;
        saveCompactUserToStorage(parsed);
      }
    }
  } catch {}

  realtimeSocket.updateProfile({ id: userId, status: normalizedStatus });
  liveChatBus?.postMessage({
    type: 'USER_PROFILE_SYNC',
    userId,
    user: { status: normalizedStatus }
  });

  if (db) {
    setDoc(
      doc(db, 'users', userId),
      {
        status: normalizedStatus,
        updatedAt: getServerNowMs()
      },
      { merge: true }
    ).catch(() => {});
  }

  if (rtdb) {
    const nowTs = getServerNowMs();
    const statusPatch = {
      status: normalizedStatus,
      isOnline: normalizedStatus !== 'offline',
      lastSeen: rtdbServerTimestamp(),
      lastSeenMs: nowTs
    };
    update(ref(rtdb, `presence/${userId}`), statusPatch).catch(() => {});
    update(ref(rtdb, `global_presence/${userId}`), statusPatch).catch(() => {});
    update(ref(rtdb, `users/${userId}/live_profile`), {
      status: normalizedStatus,
      isOnline: normalizedStatus !== 'offline',
      lastSeenMs: nowTs,
      updatedAt: nowTs,
    }).catch(() => {});
  }

  return true;
}

// Shared Firestore `users` directory cache (quota-efficient cached getDocs + localStorage snapshot)
type UsersSnapshotListener = (usersMap: Map<string, User>, meta?: { fromCache: boolean }) => void;
const sharedFsUsersListeners = new Set<UsersSnapshotListener>();
const sharedFsUsersCache = new Map<string, User>();
const FS_USERS_DIR_CACHE_KEY = 'shat_masr_fs_users_cache_v1';
const FS_USERS_DIR_CACHE_TS_KEY = 'shat_masr_fs_users_cache_ts_v1';
const FS_USERS_DIR_TTL_MS = 5 * 60 * 1000;
let sharedFsUsersTimer: ReturnType<typeof setInterval> | null = null;
let sharedFsUsersFetchInFlight = false;
let sharedFsUsersHasInitial = false;
let sharedFsUsersLastFromCache = true;
let sharedFsUsersLastServerFetchAt = 0;

function hydrateSharedFsUsersFromLocalStorage() {
  if (sharedFsUsersCache.size > 0 || typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(FS_USERS_DIR_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return;
    parsed.forEach((u: User) => {
      if (u && u.id) {
        sharedFsUsersCache.set(u.id, u);
      }
    });
    const savedTs = Number(localStorage.getItem(FS_USERS_DIR_CACHE_TS_KEY) || '0');
    if (Number.isFinite(savedTs) && savedTs > 0) {
      sharedFsUsersLastServerFetchAt = savedTs;
    }
    if (sharedFsUsersCache.size > 0) {
      sharedFsUsersHasInitial = true;
      sharedFsUsersLastFromCache = false;
    }
  } catch {}
}

function persistSharedFsUsersToLocalStorage() {
  if (typeof localStorage === 'undefined' || sharedFsUsersCache.size === 0) return;
  try {
    const compact = Array.from(sharedFsUsersCache.values()).map((u) => ({
      id: u.id,
      name: u.name,
      username: u.username,
      avatar: typeof u.avatar === 'string' && u.avatar.startsWith('data:') && u.avatar.length > 400 ? '' : (u.avatar || ''),
      countryFlag: u.countryFlag || '🇪🇬',
      country: u.country || 'مصر',
      gender: u.gender || 'male',
      ...(typeof u.age === 'number' ? { age: u.age } : {}),
      role: u.role,
      authProvider: u.authProvider,
      vipBadge: u.vipBadge || '',
      rank: (u as any).rank || '',
      nameColor: (u as any).nameColor || '',
      frameStyle: u.frameStyle || '',
      ...(u.vipExpiresAt ? { vipExpiresAt: u.vipExpiresAt } : {}),
      coins: u.coins || 0,
      earningsEgp: u.earningsEgp || 0,
      level: u.level || 1,
      xp: u.xp || 0,
      verified: Boolean(u.verified),
      isBanned: Boolean(u.isBanned),
      isMuted: Boolean(u.isMuted),
      isGuest: Boolean(u.isGuest),
      lastSeen: u.lastSeen,
      status: u.status || 'offline',
      isOnline: false,
    }));
    localStorage.setItem(FS_USERS_DIR_CACHE_KEY, JSON.stringify(compact));
    localStorage.setItem(FS_USERS_DIR_CACHE_TS_KEY, String(Date.now()));
  } catch {}
}

export function updateSharedFsUserCache(userId: string, updates: Partial<User>): void {
  if (!userId || !updates) return;
  hydrateSharedFsUsersFromLocalStorage();
  const prev = sharedFsUsersCache.get(userId);
  const nextUser: User = {
    ...(prev || {
      id: userId,
      name: updates.name || 'عضو شات مصر',
      username: updates.username || 'member',
      avatar: updates.avatar || '',
      bio: updates.bio || '',
      country: updates.country || 'مصر',
      countryFlag: updates.countryFlag || '🇪🇬',
      role: (updates.role as UserRole) || 'member',
      vipBadge: updates.vipBadge || '',
      frameStyle: updates.frameStyle || '',
      profileWallpaper: updates.profileWallpaper || '',
      fontPreference: updates.fontPreference || 'cairo',
      coins: Number(updates.coins) || 0,
      earningsEgp: Number(updates.earningsEgp) || 0,
      earningsUsd: Number(updates.earningsUsd) || 0,
      badges: Array.isArray(updates.badges) ? updates.badges : [],
      ratingPoints: 0,
      isOnline: Boolean(updates.isOnline),
      status: updates.status || 'offline',
      joinedAt: updates.joinedAt || new Date().toISOString(),
      gender: updates.gender || 'male',
      level: Number(updates.level) || 1,
      likesReceived: Number(updates.likesReceived) || 0,
      giftsReceivedCount: Number(updates.giftsReceivedCount) || 0,
    }),
    ...updates,
    id: userId,
  };
  sharedFsUsersCache.set(userId, nextUser);
  sharedFsUsersHasInitial = true;
  persistSharedFsUsersToLocalStorage();
  sharedFsUsersListeners.forEach((cb) => {
    try {
      cb(new Map(sharedFsUsersCache), { fromCache: false });
    } catch {}
  });
}

async function fetchSharedFirestoreUsers(force = false) {
  if (sharedFsUsersFetchInFlight) return;
  if (!db) {
    sharedFsUsersHasInitial = true;
    sharedFsUsersLastFromCache = false;
    sharedFsUsersListeners.forEach((cb) => {
      try {
        cb(new Map(sharedFsUsersCache), { fromCache: false });
      } catch {}
    });
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (!force && isFirestoreQuotaExceeded) {
    sharedFsUsersHasInitial = true;
    sharedFsUsersListeners.forEach((cb) => {
      try {
        cb(new Map(sharedFsUsersCache), { fromCache: true });
      } catch {}
    });
    return;
  }
  const now = Date.now();
  if (
    !force &&
    sharedFsUsersCache.size > 1 &&
    sharedFsUsersLastServerFetchAt > 0 &&
    now - sharedFsUsersLastServerFetchAt < FS_USERS_DIR_TTL_MS
  ) {
    return;
  }

  sharedFsUsersFetchInFlight = true;
  try {
    const snap = await Promise.race([
      getDocs(query(collection(db, 'users'), limit(250))),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 5500)),
    ]);
    if (!snap) {
      sharedFsUsersHasInitial = true;
      sharedFsUsersLastFromCache = false;
      sharedFsUsersListeners.forEach((cb) => {
        try {
          cb(new Map(sharedFsUsersCache), { fromCache: false });
        } catch {}
      });
      return;
    }
    if (snap.empty && sharedFsUsersCache.size > 0) {
      sharedFsUsersHasInitial = true;
      sharedFsUsersLastFromCache = false;
      sharedFsUsersListeners.forEach((cb) => {
        try {
          cb(new Map(sharedFsUsersCache), { fromCache: false });
        } catch {}
      });
      return;
    }
    if (snap.docs.length <= 1 && sharedFsUsersCache.size > 1) {
      sharedFsUsersHasInitial = true;
      sharedFsUsersLastFromCache = false;
      sharedFsUsersListeners.forEach((cb) => {
        try {
          cb(new Map(sharedFsUsersCache), { fromCache: false });
        } catch {}
      });
      return;
    }
    const nowMs = getServerNowMs();
    sharedFsUsersCache.clear();
    snap.docs.forEach((docSnap) => {
      const data = docSnap.data({ serverTimestamps: 'estimate' }) || {};
      const lastSeen =
        resolveTimestampMs(data.updatedAt) ??
        resolveTimestampMs(data.lastSeenMs ?? data.lastSeen);
      const googleAuthed = isGoogleAuthenticatedRecord(docSnap.id, data);
      const vipExpiresAt = Number(data.vipExpiresAt || data.vipActiveUntil || 0) || undefined;
      const rawRole = data.role === 'super_admin' ? 'admin' : data.role;
      const isVipExpired = Boolean(
        rawRole &&
          String(rawRole).startsWith('vip_') &&
          vipExpiresAt &&
          vipExpiresAt > 0 &&
          vipExpiresAt <= nowMs
      );
      const resolvedRole = !googleAuthed
        ? 'guest'
        : isVipExpired
        ? 'member'
        : rawRole && rawRole !== 'guest'
        ? rawRole
        : 'member';
      sharedFsUsersCache.set(docSnap.id, {
        id: docSnap.id,
        name: data.name || (googleAuthed ? 'عضو شات مصر' : 'زائر شات مصر'),
        username: data.username || 'user',
        avatar: data.avatar || '',
        countryFlag: data.countryFlag || '🇪🇬',
        country: data.country || 'مصر',
        gender: data.gender || 'male',
        ...(typeof data.age === 'number' ? { age: data.age } : {}),
        role: resolvedRole,
        authProvider: googleAuthed ? 'google' : 'guest',
        roomsCreatedCount: Number(data.roomsCreatedCount) || 0,
        vipBadge: resolvedRole === 'guest' ? '' : data.vipBadge || '',
        rank: resolvedRole === 'guest' ? 'زائر' : data.rank || '',
        nameColor: data.nameColor || '',
        ...(data.vipStartedAt ? { vipStartedAt: Number(data.vipStartedAt) } : {}),
        ...(vipExpiresAt && !isVipExpired ? { vipExpiresAt } : {}),
        ...(data.vipDurationDays ? { vipDurationDays: Number(data.vipDurationDays) } : {}),
        coins: Number(data.coins) || 0,
        earningsEgp: Number(data.earningsEgp) || 0,
        badges: resolvedRole === 'guest' ? [] : Array.isArray(data.badges) ? data.badges : [],
        ratingPoints: Number(data.ratingPoints) || 0,
        giftsReceivedCount: Number(data.giftsReceivedCount) || 0,
        level: Number(data.level) || 1,
        xp: Number(data.xp) || 0,
        verified: Boolean((data.verified || resolvedRole === 'owner') && googleAuthed),
        zodiacSign: data.zodiacSign || '',
        profileVisitsCount: Number(data.profileVisitsCount) || 0,
        isBanned: Boolean(data.isBanned),
        bannedUntil: typeof data.bannedUntil === 'number' ? data.bannedUntil : null,
        banReason: data.banReason || '',
        isMuted: Boolean(data.isMuted),
        isGuest: !googleAuthed,
        frameStyle: data.frameStyle || '',
        profileBanner: data.profileBanner || '',
        favoriteMusicUrl: data.favoriteMusicUrl || '',
        bio: data.bio || '',
        hasCustomName: Boolean(data.hasCustomName),
        hasCustomAvatar: Boolean(data.hasCustomAvatar),
        lastSeen,
        status: data.status || 'offline',
        isOnline: false
      } as User);
    });
    sharedFsUsersHasInitial = true;
    sharedFsUsersLastFromCache = false;
    sharedFsUsersLastServerFetchAt = Date.now();
    persistSharedFsUsersToLocalStorage();
    sharedFsUsersListeners.forEach((cb) => {
      try {
        cb(new Map(sharedFsUsersCache), { fromCache: false });
      } catch {}
    });
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, 'users');
    sharedFsUsersHasInitial = true;
    sharedFsUsersLastFromCache = false;
    sharedFsUsersListeners.forEach((cb) => {
      try {
        cb(new Map(sharedFsUsersCache), { fromCache: false });
      } catch {}
    });
  } finally {
    sharedFsUsersFetchInFlight = false;
  }
}

function subscribeSharedFirestoreUsers(listener: UsersSnapshotListener): () => void {
  hydrateSharedFsUsersFromLocalStorage();
  sharedFsUsersListeners.add(listener);
  if (sharedFsUsersHasInitial) {
    try {
      listener(new Map(sharedFsUsersCache), { fromCache: sharedFsUsersLastFromCache });
    } catch {}
  }

  fetchSharedFirestoreUsers(false).catch(() => {});

  const safetyTimer = !sharedFsUsersHasInitial
    ? setTimeout(() => {
        if (!sharedFsUsersHasInitial) {
          sharedFsUsersHasInitial = true;
          sharedFsUsersLastFromCache = false;
        }
        try {
          listener(new Map(sharedFsUsersCache), { fromCache: false });
        } catch {}
      }, 4500)
    : null;

  if (!sharedFsUsersTimer && db) {
    sharedFsUsersTimer = setInterval(() => {
      if (sharedFsUsersListeners.size > 0) {
        fetchSharedFirestoreUsers(false).catch(() => {});
      }
    }, FS_USERS_DIR_TTL_MS);
  }

  return () => {
    if (safetyTimer) clearTimeout(safetyTimer);
    sharedFsUsersListeners.delete(listener);
    if (sharedFsUsersListeners.size === 0 && sharedFsUsersTimer) {
      clearInterval(sharedFsUsersTimer);
      sharedFsUsersTimer = null;
    }
  };
}

// Subscribe to ALL registered users in real time via shared Firestore + RTDB `users/{uid}` live profile & rank fields + `presence`
export function subscribeToAllUsers(
  onUsers: (users: User[]) => void
): () => void {
  let fsUsersMap = new Map<string, User>();
  const rtdbUsersMap = new Map<string, Partial<User> & { updatedAt?: number }>();
  const rtdbRanksMap = new Map<string, Partial<User> & { updatedAt?: number }>();
  const rtdbPresenceMap = new Map<string, { isOnline: boolean; lastSeen: number; status?: User['status']; currentRoom?: string | null }>();

  const extractProfileAndRankPatch = (entry: any): (Partial<User> & { updatedAt?: number }) | null => {
    if (!entry || typeof entry !== 'object') return null;
    const src = entry.live_profile && typeof entry.live_profile === 'object' ? { ...entry, ...entry.live_profile } : entry;
    const patch: Partial<User> & { updatedAt?: number } = {};
    if (src.id !== undefined) patch.id = String(src.id);
    if (src.name !== undefined && String(src.name).trim()) patch.name = String(src.name);
    if (src.username !== undefined && String(src.username).trim()) patch.username = String(src.username);
    const resolvedAvatar = src.avatar || src.photoURL || src.image;
    if (resolvedAvatar !== undefined && String(resolvedAvatar).trim()) patch.avatar = String(resolvedAvatar);
    if (src.bio !== undefined) patch.bio = String(src.bio);
    if (src.country !== undefined) patch.country = String(src.country);
    if (src.countryFlag !== undefined) patch.countryFlag = String(src.countryFlag);
    if (src.gender !== undefined) patch.gender = src.gender;
    if (src.age !== undefined) patch.age = Number(src.age);
    if (src.status !== undefined) patch.status = src.status;
    if (src.authProvider !== undefined) patch.authProvider = src.authProvider;
    if (src.isGuest !== undefined) patch.isGuest = Boolean(src.isGuest);
    if (src.hasCustomName !== undefined) patch.hasCustomName = Boolean(src.hasCustomName);
    if (src.hasCustomAvatar !== undefined) patch.hasCustomAvatar = Boolean(src.hasCustomAvatar);
    if (src.role !== undefined) patch.role = src.role;
    if (src.rank !== undefined) patch.rank = src.rank;
    if (src.vipBadge !== undefined) patch.vipBadge = src.vipBadge;
    if (src.nameColor !== undefined) patch.nameColor = src.nameColor;
    if (src.frameStyle !== undefined) patch.frameStyle = src.frameStyle;
    if (src.vipExpiresAt !== undefined) patch.vipExpiresAt = Number(src.vipExpiresAt);
    if (src.verified !== undefined) patch.verified = Boolean(src.verified);
    if (src.isBanned !== undefined) patch.isBanned = Boolean(src.isBanned);
    if (src.bannedUntil !== undefined) patch.bannedUntil = src.bannedUntil;
    if (src.banReason !== undefined) patch.banReason = src.banReason;
    if (src.isMuted !== undefined) patch.isMuted = Boolean(src.isMuted);
    if (src.mutedUntil !== undefined) patch.mutedUntil = src.mutedUntil;
    if (src.coins !== undefined) patch.coins = Number(src.coins);
    if (src.updatedAt !== undefined) patch.updatedAt = Number(src.updatedAt);
    return Object.keys(patch).length > 0 ? patch : null;
  };

  const emit = () => {
    const now = getServerNowMs();
    const combinedIds = new Set<string>();
    fsUsersMap.forEach((_, id) => combinedIds.add(id));
    rtdbUsersMap.forEach((_, id) => combinedIds.add(id));

    const result: User[] = [];
    combinedIds.forEach((uid) => {
      const base = fsUsersMap.get(uid);
      const rtdbUser = rtdbUsersMap.get(uid);
      const rankPatch = rtdbRanksMap.get(uid);
      if (!base && !rtdbUser?.name) return;

      const p = rtdbPresenceMap.get(uid);
      const isOnline = Boolean(p && p.isOnline === true && now - p.lastSeen <= PRESENCE_OFFLINE_TIMEOUT_MS);
      const isGuestRec =
        (rankPatch?.role || rtdbUser?.role || base?.role) === 'guest' ||
        Boolean(rtdbUser?.isGuest ?? base?.isGuest) ||
        uid.startsWith('guest_');

      result.push({
        ...CURRENT_USER,
        role: isGuestRec ? 'guest' : 'member',
        isGuest: isGuestRec,
        authProvider: isGuestRec ? 'guest' : 'google',
        ...(base || {}),
        ...(rtdbUser || {}),
        ...(rankPatch || {}),
        id: uid,
        isOnline,
        lastSeen: p?.lastSeen ?? rtdbUser?.lastSeen ?? base?.lastSeen,
        currentRoom: p?.currentRoom ?? base?.currentRoom ?? null,
        status: isOnline ? (p?.status || rtdbUser?.status || base?.status || 'online') : 'offline',
      } as User);
    });
    onUsers(result);
  };

  const unsubFirestore = subscribeSharedFirestoreUsers((nextMap) => {
    fsUsersMap = nextMap;
    emit();
  });

  let unsubRtdbUsers: (() => void) | null = null;
  let unsubRtdbRankOverrides: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdbUsers = onValue(
        ref(rtdb, 'users'),
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([uid, entry]: [string, any]) => {
              const patch = extractProfileAndRankPatch(entry);
              if (patch) {
                const prev = rtdbUsersMap.get(uid);
                if (!prev || (patch.updatedAt || 0) >= (prev.updatedAt || 0)) {
                  rtdbUsersMap.set(uid, { ...(prev || {}), ...patch });
                }
              }
            });
            emit();
          }
        },
        () => {}
      );
    } catch {}
    try {
      unsubRtdbRankOverrides = onValue(
        ref(rtdb, 'app_config/user_ranks'),
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([uid, entry]: [string, any]) => {
              const patch = extractProfileAndRankPatch(entry);
              if (patch) {
                const prev = rtdbRanksMap.get(uid);
                if (!prev || (patch.updatedAt || 0) >= (prev.updatedAt || 0)) {
                  rtdbRanksMap.set(uid, { ...(prev || {}), ...patch });
                  updateSharedFsUserCache(uid, patch);
                }
              }
            });
            emit();
          }
        },
        () => {}
      );
    } catch {}
  }

  const unsubRtdbPresence = subscribeSharedRtdbPresence((val) => {
    const now = getServerNowMs();
    rtdbPresenceMap.clear();
    if (val && typeof val === 'object') {
      Object.entries(val).forEach(([uid, entry]: [string, any]) => {
        if (!entry || typeof entry !== 'object') return;
        const resolvedId = String(entry.userId || entry.id || uid);
        const seen = resolveTimestampMs(entry.lastSeen ?? entry.lastSeenMs) || 0;
        const flagOnline = entry.isOnline === true || entry.online === true;
        if (flagOnline && entry.status !== 'offline' && seen > 0 && now - seen <= PRESENCE_OFFLINE_TIMEOUT_MS) {
          rtdbPresenceMap.set(resolvedId, {
            isOnline: true,
            lastSeen: seen,
            status: entry.status || 'online',
            currentRoom: entry.currentRoom ?? null
          });
        }
      });
    }
    emit();
  });

  return () => {
    unsubFirestore();
    if (unsubRtdbUsers) unsubRtdbUsers();
    if (unsubRtdbRankOverrides) unsubRtdbRankOverrides();
    unsubRtdbPresence();
  };
}

// ==========================================
// 4. ADMIN CONTROL PANEL ACTIONS (Firestore Users + Coins + Role + Ban + RTDB Audit Logs & Broadcasts)
// ==========================================

export interface AdminLogEntry {
  id: string;
  action: string;
  actorId: string;
  actorName: string;
  targetUserId?: string;
  targetUserName?: string;
  reason?: string;
  details?: string;
  createdAt: number;
}

export interface OwnerBroadcastPayload {
  id: string;
  message: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  active: boolean;
  createdAt: number;
}

export interface PromotionRecord {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  newRole: UserRole;
  previousRole?: UserRole;
  rank: string;
  vipBadge: string;
  nameColor: string;
  frameStyle: string;
  actorId: string;
  actorName: string;
  source: 'admin_panel' | 'payment_approval' | 'system';
  announcementKind?: 'promotion' | 'demotion' | 'ban' | 'unban';
  reason?: string;
  isBanned?: boolean;
  bannedUntil?: number | null;
  createdAt: number;
}

export async function writeAdminLog(entry: Omit<AdminLogEntry, 'id' | 'createdAt'>): Promise<void> {
  const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const nowTs = getServerNowMs();
  const payload: AdminLogEntry = {
    id,
    action: sanitizeTextPayload(entry.action || 'admin_action', 60) || 'admin_action',
    actorId: sanitizeTextPayload(entry.actorId || 'system', 160) || 'system',
    actorName: sanitizeTextPayload(entry.actorName || 'الإدارة العليا', 120) || 'الإدارة العليا',
    ...(entry.targetUserId ? { targetUserId: sanitizeTextPayload(entry.targetUserId, 160) } : {}),
    ...(entry.targetUserName ? { targetUserName: sanitizeTextPayload(entry.targetUserName, 120) } : {}),
    ...(entry.reason ? { reason: sanitizeTextPayload(entry.reason, 300) } : {}),
    ...(entry.details ? { details: sanitizeTextPayload(entry.details, 300) } : {}),
    createdAt: nowTs,
  };
  if (rtdb) {
    set(ref(rtdb, `moderation/admin_logs/${id}`), payload).catch(() => {});
  }
  if (db) {
    setDoc(doc(db, 'adminLogs', id), {
      action: payload.action,
      actorId: payload.actorId,
      actorName: payload.actorName,
      targetUserId: payload.targetUserId || '',
      targetName: payload.targetUserName || '',
      details: sanitizeTextPayload(
        [payload.details, payload.reason].filter(Boolean).join(' • '),
        900
      ) || payload.action,
      timestamp: nowTs,
      createdAtMs: nowTs,
    }).catch(() => {});
  }
}

export interface AdminUpdateMeta {
  actorId?: string;
  actorName?: string;
  actorAvatar?: string;
  reason?: string;
  actionType?: string;
  targetUserName?: string;
  previousRole?: UserRole;
  skipNotification?: boolean;
}

const ROLE_DEFAULT_META: Record<
  string,
  { rank: string; nameColor: string; vipBadge: string; frameStyle: string }
> = {
  owner: {
    rank: 'المالك الحصري 👑',
    nameColor: '#D97706',
    vipBadge: 'المالك 👑',
    frameStyle: 'border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.85)]',
  },
  admin: {
    rank: 'أدمن الإدارة ⭐',
    nameColor: '#DC2626',
    vipBadge: 'أدمن الإدارة ⭐',
    frameStyle: 'border-indigo-400 shadow-[0_0_18px_rgba(99,102,241,0.7)]',
  },
  vip_diamond: {
    rank: 'VIP دايموند 💎',
    nameColor: '#0284C7',
    vipBadge: 'VIP دايموند 💎',
    frameStyle: 'border-cyan-400 shadow-[0_0_18px_rgba(6,182,212,0.8)]',
  },
  vip_gold: {
    rank: 'VIP ذهبي 👑',
    nameColor: '#D97706',
    vipBadge: 'VIP ذهبي 👑',
    frameStyle: 'border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.6)]',
  },
  vip_silver: {
    rank: 'VIP فضي 🪙',
    nameColor: '#475569',
    vipBadge: 'VIP فضي 🪙',
    frameStyle: 'border-slate-300 shadow-[0_0_12px_rgba(148,163,184,0.6)]',
  },
  vip_bronze: {
    rank: 'VIP برونزي 🥉',
    nameColor: '#B45309',
    vipBadge: 'VIP برونزي 🥉',
    frameStyle: 'border-orange-400 shadow-[0_0_12px_rgba(249,115,22,0.5)]',
  },
  member: {
    rank: 'عضو مسجل',
    nameColor: '#0F172A',
    vipBadge: '',
    frameStyle: '',
  },
  guest: {
    rank: 'زائر',
    nameColor: '#334155',
    vipBadge: '',
    frameStyle: '',
  },
};

export async function recordPromotionEvent(
  promo: Omit<PromotionRecord, 'id' | 'createdAt'>
): Promise<PromotionRecord> {
  const nowTs = getServerNowMs();
  const id = `promo_${nowTs}_${Math.random().toString(36).slice(2, 7)}`;
  const fullPromo: PromotionRecord = {
    ...promo,
    id,
    createdAt: nowTs,
  };

  if (db) {
    setDoc(doc(db, 'promotions', id), {
      id,
      userId: fullPromo.userId,
      userName: sanitizeTextPayload(fullPromo.userName || 'عضو شات مصر', 120),
      newRole: fullPromo.newRole,
      previousRole: fullPromo.previousRole || 'member',
      rank: sanitizeTextPayload(fullPromo.rank || fullPromo.newRole, 80),
      vipBadge: sanitizeTextPayload(fullPromo.vipBadge || '', 64),
      nameColor: sanitizeTextPayload(fullPromo.nameColor || '#D97706', 64),
      frameStyle: sanitizeTextPayload(fullPromo.frameStyle || '', 64),
      actorId: sanitizeTextPayload(fullPromo.actorId || 'system', 160),
      actorName: sanitizeTextPayload(fullPromo.actorName || 'الإدارة العليا', 120),
      source: fullPromo.source || 'admin_panel',
      createdAt: nowTs,
    }).catch(() => {});
  }

  if (rtdb) {
    set(ref(rtdb, `moderation/promotions/${id}`), fullPromo).catch(() => {});
    set(ref(rtdb, 'app_config/latest_promotion'), fullPromo).catch(() => {});
  }

  realtimeSocket.sendPromotionAnnounced(fullPromo);
  liveChatBus?.postMessage({
    type: 'PROMOTION_ANNOUNCED',
    promotion: fullPromo,
  });

  return fullPromo;
}

export function subscribeToPromotions(
  onPromotion: (promo: PromotionRecord) => void
): () => void {
  const seenIds = new Set<string>();
  const mountedAt = getServerNowMs();

  const emitIfNew = (promo: any) => {
    if (!promo || !promo.id || !promo.userId || !promo.newRole) return;
    if (seenIds.has(promo.id)) return;
    const ts = resolveTimestampMs(promo.createdAt) || 0;
    if (ts > 0 && mountedAt - ts > 60_000) {
      seenIds.add(promo.id);
      return;
    }
    seenIds.add(promo.id);
    onPromotion({
      ...promo,
      createdAt: ts || getServerNowMs(),
    } as PromotionRecord);
  };

  const unsubSocket = realtimeSocket.subscribeToPromotionAnnouncements(emitIfNew);

  let unsubRtdb: (() => void) | null = null;
  let unsubRtdbList: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdb = onValue(
        ref(rtdb, 'app_config/latest_promotion'),
        (snap) => {
          emitIfNew(snap.val());
        },
        () => {}
      );
    } catch {}
    try {
      const promosQ = rtdbQuery(ref(rtdb, 'moderation/promotions'), orderByChild('createdAt'), limitToLast(5));
      unsubRtdbList = onValue(
        promosQ,
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.values(val).forEach((p: any) => emitIfNew(p));
          }
        },
        () => {}
      );
    } catch {}
  }

  const handleBus = (e: MessageEvent) => {
    if (e.data?.type === 'PROMOTION_ANNOUNCED' && e.data.promotion) {
      emitIfNew(e.data.promotion);
    }
  };
  liveChatBus?.addEventListener('message', handleBus);

  return () => {
    unsubSocket();
    if (unsubRtdb) unsubRtdb();
    if (unsubRtdbList) unsubRtdbList();
    liveChatBus?.removeEventListener('message', handleBus);
  };
}

export async function adminUpdateUser(
  targetUserId: string,
  updates: Partial<User>,
  meta?: AdminUpdateMeta
): Promise<void> {
  const cleanTargetId = String(targetUserId || '').trim();
  if (!cleanTargetId || cleanTargetId.includes('/')) {
    throw new Error('معرّف العضو غير صالح');
  }

  const enrichedUpdates: Partial<User> = { ...updates };
  if (updates.role !== undefined && ROLE_DEFAULT_META[updates.role]) {
    const roleMeta = ROLE_DEFAULT_META[updates.role];
    if (updates.rank === undefined) enrichedUpdates.rank = roleMeta.rank;
    if (updates.nameColor === undefined) enrichedUpdates.nameColor = roleMeta.nameColor;
    if (updates.vipBadge === undefined) enrichedUpdates.vipBadge = roleMeta.vipBadge;
    if (updates.frameStyle === undefined) enrichedUpdates.frameStyle = roleMeta.frameStyle;
  }

  const cleanUpdates = Object.fromEntries(
    Object.entries(enrichedUpdates).filter(([, v]) => v !== undefined)
  );
  const nowTs = getServerNowMs();
  const payloadWithTime = {
    ...cleanUpdates,
    updatedAt: nowTs
  };

  let fsSucceeded = false;
  let fsError: any = null;
  let ownerServerHandled = false;

  // The primary owner must write privileged moderation changes through the
  // Firebase-token-verified Cloud Function; client Firestore rules may deny these writes.
  const ownerEmail = (auth?.currentUser?.email || '').toLowerCase().trim();
  if (auth?.currentUser && ownerEmail === PRIMARY_OWNER_EMAIL.toLowerCase()) {
    if (auth.currentUser.emailVerified !== true) {
      throw new Error('يجب توثيق بريد حساب المالك قبل تنفيذ إجراءات الإدارة');
    }
    let action = '';
    let payload: Record<string, unknown> = {};
    if (cleanUpdates.role !== undefined) {
      action = 'set_role';
      payload = {
        role: cleanUpdates.role,
        vipBadge: cleanUpdates.vipBadge || '',
        rank: cleanUpdates.rank || '',
        nameColor: cleanUpdates.nameColor || '',
        frameStyle: cleanUpdates.frameStyle || '',
      };
    } else if (cleanUpdates.isBanned !== undefined || cleanUpdates.bannedUntil !== undefined) {
      action = 'set_ban';
      const until = Number(cleanUpdates.bannedUntil) || 0;
      const banned = Boolean(cleanUpdates.isBanned || until > Date.now());
      payload = {
        isBanned: banned,
        durationMs: banned && until > Date.now() ? until - Date.now() : 0,
        reason: cleanUpdates.banReason || '',
      };
    } else if (cleanUpdates.isMuted !== undefined) {
      action = 'set_mute';
      payload = { isMuted: Boolean(cleanUpdates.isMuted) };
    } else if (cleanUpdates.verified !== undefined) {
      action = 'set_verified';
      payload = { verified: Boolean(cleanUpdates.verified) };
    }

    if (action) {
      const idToken = await auth.currentUser.getIdToken(true);
      const postOwnerAction = async (url: string) => {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ targetUserId: cleanTargetId, action, payload }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data?.success !== true) {
          throw new Error(data?.error || `فشل تنفيذ إجراء المالك (HTTP ${response.status})`);
        }
        return data;
      };
      try {
        try {
          await postOwnerAction('/api/owner/moderation');
        } catch (proxyError) {
          // Use the direct Cloud Function only when the same-origin API proxy is unavailable.
          if (proxyError instanceof Error && /HTTP (401|403)/.test(proxyError.message)) throw proxyError;
          await postOwnerAction(`${CLOUD_FUNCTIONS_BASE_URL}/ownerModerationAction`);
        }
        fsSucceeded = true;
        ownerServerHandled = true;
      } catch (serverError) {
        throw serverError;
      }
    }
  }

  if (db && !ownerServerHandled) {
    try {
      await setDoc(doc(db, 'users', cleanTargetId), payloadWithTime, { merge: true });
      fsSucceeded = true;
    } catch (e) {
      fsError = e;
      console.warn('Admin update Firestore notice:', e);
    }
  }

  let rtdbRankSucceeded = false;
  if (rtdb) {
    const rankMirrorFields: Record<string, any> = { updatedAt: nowTs };
    ([
      'name',
      'avatar',
      'bio',
      'countryFlag',
      'status',
      'role',
      'rank',
      'vipBadge',
      'nameColor',
      'frameStyle',
      'verified',
      'isBanned',
      'bannedUntil',
      'banReason',
      'isMuted',
      'mutedUntil',
      'kickedAt',
      'kickReason',
      'coins',
    ] as const).forEach((k) => {
      if ((cleanUpdates as any)[k] !== undefined) {
        rankMirrorFields[k] = (cleanUpdates as any)[k];
      }
    });

    const rtdbResults = await Promise.allSettled([
      update(ref(rtdb, `app_config/user_ranks/${cleanTargetId}`), rankMirrorFields),
      update(ref(rtdb, `users/${cleanTargetId}/live_profile`), {
        ...cleanUpdates,
        updatedAt: nowTs,
      }),
      update(ref(rtdb, `users/${cleanTargetId}`), rankMirrorFields),
    ]);
    rtdbRankSucceeded = rtdbResults.some((r) => r.status === 'fulfilled');
  }

  if (!fsSucceeded && !rtdbRankSucceeded) {
    throw fsError || new Error('تعذر حفظ تحديث الرتبة أو الصلاحية في قاعدة البيانات');
  }

  updateSharedFsUserCache(cleanTargetId, cleanUpdates);

  realtimeSocket.sendAdminAction(cleanTargetId, cleanUpdates);
  liveChatBus?.postMessage({
    type: 'ADMIN_USER_UPDATED',
    userId: cleanTargetId,
    updates: cleanUpdates
  });

  const actorId = meta?.actorId || currentAuthUid || 'system_admin';
  const actorName = meta?.actorName || 'الإدارة العليا';
  const actorAvatar = meta?.actorAvatar || '';
  const cachedTarget = sharedFsUsersCache.get(targetUserId);
  const targetUserName = meta?.targetUserName || enrichedUpdates.name || cachedTarget?.name || targetUserId;
  const actionType =
    meta?.actionType ||
    (updates.role !== undefined
      ? 'role_change'
      : updates.isBanned !== undefined
      ? (updates.isBanned ? 'ban_user' : 'unban_user')
      : updates.isMuted !== undefined
      ? (updates.isMuted ? 'mute_user' : 'unmute_user')
      : updates.verified !== undefined
      ? 'verify_badge'
      : updates.warningsCount !== undefined
      ? 'warning'
      : 'profile_moderation');

  writeAdminLog({
    action: actionType,
    actorId,
    actorName,
    targetUserId,
    targetUserName,
    reason: meta?.reason,
    details: enrichedUpdates.role ? `الرتبة: ${enrichedUpdates.rank || enrichedUpdates.role}` : undefined,
  }).catch(() => {});

  const isPromotedRole =
    updates.role !== undefined && isPaidMembershipRole(updates.role);
  const isDemotedRole =
    updates.role !== undefined && !isPaidMembershipRole(updates.role);
  const isBanChanged =
    updates.isBanned === true ||
    updates.isBanned === false ||
    (typeof updates.bannedUntil === 'number' && updates.bannedUntil > nowTs);

  if (isPromotedRole && updates.role) {
    recordPromotionEvent({
      userId: targetUserId,
      userName: targetUserName,
      userAvatar: enrichedUpdates.avatar || cachedTarget?.avatar || '',
      newRole: updates.role,
      previousRole: meta?.previousRole || cachedTarget?.role || 'member',
      rank: enrichedUpdates.rank || ROLE_DEFAULT_META[updates.role]?.rank || updates.role,
      vipBadge: enrichedUpdates.vipBadge || ROLE_DEFAULT_META[updates.role]?.vipBadge || '',
      nameColor: enrichedUpdates.nameColor || ROLE_DEFAULT_META[updates.role]?.nameColor || '#D97706',
      frameStyle: enrichedUpdates.frameStyle || ROLE_DEFAULT_META[updates.role]?.frameStyle || '',
      actorId,
      actorName,
      source: 'admin_panel',
      announcementKind: 'promotion',
    }).catch(() => {});
  } else if (isDemotedRole && updates.role) {
    recordPromotionEvent({
      userId: targetUserId,
      userName: targetUserName,
      userAvatar: enrichedUpdates.avatar || cachedTarget?.avatar || '',
      newRole: updates.role,
      previousRole: meta?.previousRole || cachedTarget?.role || 'member',
      rank: enrichedUpdates.rank || ROLE_DEFAULT_META[updates.role]?.rank || updates.role,
      vipBadge: enrichedUpdates.vipBadge ?? '',
      nameColor: enrichedUpdates.nameColor || ROLE_DEFAULT_META[updates.role]?.nameColor || '#334155',
      frameStyle: enrichedUpdates.frameStyle ?? '',
      actorId,
      actorName,
      source: 'admin_panel',
      announcementKind: 'demotion',
    }).catch(() => {});
  } else if (isBanChanged) {
    const nowBannedFlag = Boolean(
      updates.isBanned === true ||
      (typeof updates.bannedUntil === 'number' && updates.bannedUntil > nowTs)
    );
    const effectiveRole = cachedTarget?.role || 'member';
    recordPromotionEvent({
      userId: targetUserId,
      userName: targetUserName,
      userAvatar: enrichedUpdates.avatar || cachedTarget?.avatar || '',
      newRole: effectiveRole,
      previousRole: effectiveRole,
      rank: ROLE_DEFAULT_META[effectiveRole]?.rank || effectiveRole,
      vipBadge: cachedTarget?.vipBadge || '',
      nameColor: ROLE_DEFAULT_META[effectiveRole]?.nameColor || '#0F172A',
      frameStyle: cachedTarget?.frameStyle || '',
      actorId,
      actorName,
      source: 'admin_panel',
      announcementKind: nowBannedFlag ? 'ban' : 'unban',
      reason: meta?.reason || enrichedUpdates.banReason,
      isBanned: nowBannedFlag,
      bannedUntil: updates.bannedUntil ?? null,
    }).catch(() => {});
  }

  if (meta && !meta.skipNotification) {
    let kind: RealtimeUserNotification['kind'] = 'admin_notice';
    let msg = '';
    if (updates.role !== undefined) {
      const rankLabel = enrichedUpdates.rank || enrichedUpdates.vipBadge || updates.role;
      if (isPaidMembershipRole(updates.role)) {
        kind = 'promotion';
        msg = `مبروك! تمت ترقية رتبتك إلى "${rankLabel}" بواسطة ${actorName} 🎉`;
      } else {
        kind = 'admin_notice';
        msg = `تم تعديل رتبتك إلى "${rankLabel}" بواسطة ${actorName}`;
      }
    } else if (updates.isBanned === true || (typeof updates.bannedUntil === 'number' && updates.bannedUntil > nowTs)) {
      kind = 'admin_ban';
      msg = `تم تقييد/حظر حسابك بواسطة ${actorName}${meta.reason ? ` • السبب: ${meta.reason}` : ''}`;
    } else if (updates.isBanned === false) {
      kind = 'admin_notice';
      msg = `تم رفع الحظر عن حسابك بواسطة ${actorName} ✅`;
    } else if (updates.isMuted === true) {
      kind = 'admin_mute';
      msg = `تم كتم حسابك بواسطة ${actorName}${meta.reason ? ` • السبب: ${meta.reason}` : ''}`;
    } else if (updates.isMuted === false) {
      kind = 'admin_notice';
      msg = `تم فك الكتم عن حسابك بواسطة ${actorName} 🔊`;
    } else if (updates.verified === true) {
      kind = 'promotion';
      msg = `تهانينا! تم توثيق حسابك بالشارة الزرقاء بواسطة ${actorName} ✓`;
    } else if (updates.warningsCount !== undefined) {
      kind = 'admin_notice';
      msg = `تلقيت تنبيهاً إدارياً من ${actorName}${meta.reason ? `: ${meta.reason}` : ''}`;
    }

    if (msg && actorId !== targetUserId) {
      sendUserRealtimeNotification({
        targetUserId,
        actorId,
        actorName,
        actorAvatar,
        kind,
        message: msg,
        refId: targetUserId,
      }).catch(() => {});
    }
  }
}

export async function kickUserFromRoom(params: {
  targetUserId: string;
  targetUserName?: string;
  roomId: string;
  roomTitle?: string;
  actor: User;
  reason?: string;
}): Promise<void> {
  const { targetUserId, targetUserName = 'عضو', roomId, roomTitle = 'الغرفة', actor, reason = 'بقرار إداري من المشرفين' } = params;
  if (!targetUserId || !actor?.id || targetUserId === actor.id) return;
  const kickedAt = getServerNowMs();
  const safeReason = sanitizeTextPayload(reason, 220) || 'بقرار إداري من المشرفين';

  await adminUpdateUser(
    targetUserId,
    {
      currentRoom: null,
      kickedAt,
      kickReason: `${roomTitle}: ${safeReason}`,
    },
    {
      actorId: actor.id,
      actorName: actor.name || 'الإدارة',
      actorAvatar: actor.avatar || '',
      reason: safeReason,
      actionType: 'kick_from_room',
      targetUserName,
      skipNotification: true,
    }
  );

  if (db && roomId) {
    deleteDoc(doc(db, 'rooms', roomId, 'presence', targetUserId)).catch(() => {});
  }

  await sendUserRealtimeNotification({
    targetUserId,
    actorId: actor.id,
    actorName: actor.name || 'الإدارة',
    actorAvatar: actor.avatar || '',
    kind: 'admin_kick',
    message: `تم طردك من "${roomTitle}" بواسطة ${actor.name || 'الإدارة'} • السبب: ${safeReason}`,
    refId: roomId,
  }).catch(() => {});
}

export async function broadcastOwnerAnnouncement(params: {
  actor: User;
  message: string;
  onlineUserIds?: string[];
}): Promise<OwnerBroadcastPayload | null> {
  const { actor, message, onlineUserIds = [] } = params;
  const cleanMsg = sanitizeTextPayload(message, 450);
  if (!cleanMsg || !actor?.id) return null;
  const id = `bcast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const nowTs = getServerNowMs();

  const payload: OwnerBroadcastPayload = {
    id,
    message: cleanMsg,
    senderId: actor.id,
    senderName: actor.name || 'إدارة شات مصر',
    senderAvatar: actor.avatar || '',
    active: true,
    createdAt: nowTs,
  };

  const pinData: PinnedRoomMessage = {
    id,
    senderId: actor.id,
    senderName: `👑 ${actor.name || 'إدارة شات مصر'}`,
    content: `📢 إعلان عام: ${cleanMsg}`,
    pinnedBy: actor.name || 'إدارة شات مصر',
    pinnedAt: nowTs,
  };

  // 1. Live WebSocket + Express API persistence
  realtimeSocket.sendOwnerBroadcastUpdate({
    id,
    message: cleanMsg,
    senderId: payload.senderId,
    senderName: payload.senderName,
    timestamp: nowTs,
    active: true,
  });
  fetchWithFirebaseAuth('/api/admin/broadcast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id,
      message: cleanMsg,
      senderId: payload.senderId,
      senderName: payload.senderName,
      timestamp: nowTs,
      active: true,
    }),
  }).catch(() => {});

  // 2. Firestore shared announcement doc (strictly matches isValidSharedAppConfigDoc)
  if (db) {
    setDoc(doc(db, 'app_config', 'owner_broadcast'), {
      id,
      message: cleanMsg,
      senderId: payload.senderId,
      senderName: sanitizeTextPayload(payload.senderName, 120),
      active: true,
      timestamp: nowTs,
    }).catch(() => {});
  }

  // 3. RTDB readable app_config + moderation broadcasts
  if (rtdb) {
    set(ref(rtdb, 'app_config/owner_broadcast'), payload).catch(() => {});
    set(ref(rtdb, 'moderation/broadcasts/latest'), payload).catch(() => {});
  }

  // 4. Pin announcement inside primary public rooms across WS + RTDB + local cache
  setRoomPinnedMessage('room_egypt', pinData).catch(() => {});
  setRoomPinnedMessage('room_egypt2', pinData).catch(() => {});

  // 5. Admin audit log
  writeAdminLog({
    action: 'global_broadcast',
    actorId: actor.id,
    actorName: actor.name || 'الإدارة العليا',
    details: cleanMsg,
  }).catch(() => {});

  const generalNoticeText = `📢 إعلان إداري عام: ${cleanMsg}`;
  ['room_egypt', 'room_egypt2'].forEach((rid) => {
    sendFirestoreMessage(rid, {
      senderId: actor.id,
      senderName: actor.name || 'إدارة شات مصر',
      senderAvatar: actor.avatar || '',
      senderRole: actor.role || 'owner',
      senderVipBadge: actor.vipBadge || 'المالك 👑',
      type: 'text',
      content: generalNoticeText,
      text: generalNoticeText,
    }).catch(() => {});
  });

  const uniqueRecipients = Array.from(new Set(onlineUserIds.filter((uid) => uid && uid !== actor.id))).slice(0, 60);
  if (uniqueRecipients.length > 0) {
    Promise.allSettled(
      uniqueRecipients.map((uid) =>
        sendUserRealtimeNotification({
          targetUserId: uid,
          actorId: actor.id,
          actorName: actor.name || 'إدارة شات مصر',
          actorAvatar: actor.avatar || '',
          kind: 'broadcast',
          message: `📢 تعميم عام من الإدارة: ${cleanMsg}`,
          refId: id,
        })
      )
    ).catch(() => {});
  }

  return payload;
}

export async function stopOwnerBroadcast(actor?: Pick<User, 'id' | 'name'>): Promise<void> {
  const nowTs = getServerNowMs();

  realtimeSocket.sendOwnerBroadcastUpdate(null);
  fetchWithFirebaseAuth('/api/admin/broadcast', { method: 'DELETE' }).catch(() => {});

  if (db) {
    setDoc(doc(db, 'app_config', 'owner_broadcast'), {
      id: `stopped_${nowTs}`,
      message: '',
      senderId: actor?.id || 'system',
      senderName: sanitizeTextPayload(actor?.name || 'الإدارة العليا', 120),
      active: false,
      timestamp: nowTs,
    }).catch(() => {});
  }

  if (rtdb) {
    set(ref(rtdb, 'app_config/owner_broadcast'), { active: false, message: '', createdAt: nowTs }).catch(() => {});
    set(ref(rtdb, 'moderation/broadcasts/latest'), { active: false, message: '', createdAt: nowTs }).catch(() => {});
  }

  setRoomPinnedMessage('room_egypt', null).catch(() => {});
  setRoomPinnedMessage('room_egypt2', null).catch(() => {});

  writeAdminLog({
    action: 'stop_broadcast',
    actorId: actor?.id || currentAuthUid || 'system',
    actorName: actor?.name || 'الإدارة العليا',
    details: 'تم إيقاف الإعلان العام وإلغاء تثبيته',
  }).catch(() => {});
}

export function subscribeToOwnerBroadcast(
  onUpdate: (broadcast: OwnerBroadcastPayload | null) => void
): () => void {
  const normalizeBroadcast = (val: any): OwnerBroadcastPayload | null => {
    if (!val || typeof val !== 'object' || !val.message || val.active === false) {
      return null;
    }
    return {
      id: String(val.id || ''),
      message: String(val.message || ''),
      senderId: String(val.senderId || ''),
      senderName: String(val.senderName || 'الإدارة'),
      senderAvatar: String(val.senderAvatar || ''),
      active: val.active !== false,
      createdAt: resolveTimestampMs(val.createdAt ?? val.timestamp) || Date.now(),
    };
  };

  let latestUpdateTs = 0;
  let lastEmittedKey = '__init__';

  const emitNormalized = (raw: any, forceNull = false) => {
    const normalized = normalizeBroadcast(raw);
    const ts = normalized ? normalized.createdAt : resolveTimestampMs(raw?.createdAt ?? raw?.timestamp) || getServerNowMs();
    if (normalized) {
      if (ts + 500 < latestUpdateTs && lastEmittedKey !== '__init__' && lastEmittedKey !== 'null') {
        return;
      }
      latestUpdateTs = Math.max(latestUpdateTs, ts);
      const nextKey = `${normalized.id}:${normalized.message}`;
      if (nextKey === lastEmittedKey) return;
      lastEmittedKey = nextKey;
      onUpdate(normalized);
    } else if (forceNull || raw !== undefined) {
      if (ts + 500 < latestUpdateTs && lastEmittedKey !== '__init__') return;
      latestUpdateTs = Math.max(latestUpdateTs, ts);
      if (lastEmittedKey === 'null') return;
      lastEmittedKey = 'null';
      onUpdate(null);
    }
  };

  fetchWithFirebaseAuth('/api/admin/broadcast')
    .then((r) => (r.ok ? r.json() : null))
    .then((res) => {
      if (res?.ok) {
        emitNormalized(res.broadcast, true);
      }
    })
    .catch(() => {});

  const unsubSocket = realtimeSocket.subscribeToOwnerBroadcast((b) => {
    emitNormalized(b, true);
  });

  let unsubRtdbAppConfig: (() => void) | null = null;
  let unsubRtdbModeration: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdbAppConfig = onValue(
        ref(rtdb, 'app_config/owner_broadcast'),
        (snap) => {
          if (snap.exists()) emitNormalized(snap.val(), true);
        },
        () => {}
      );
      unsubRtdbModeration = onValue(
        ref(rtdb, 'moderation/broadcasts/latest'),
        (snap) => {
          if (snap.exists()) emitNormalized(snap.val(), true);
        },
        () => {}
      );
    } catch {}
  }

  let unsubFs: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      unsubFs = onSnapshot(
        doc(db, 'app_config', 'owner_broadcast'),
        (snap) => {
          if (snap.exists()) emitNormalized(snap.data(), true);
        },
        (err) => {
          if (isQuotaExhaustedError(err)) {
            handleFirestoreError(err, OperationType.GET, 'app_config/owner_broadcast');
          }
        }
      );
    } catch {}
  }

  return () => {
    unsubSocket();
    if (unsubRtdbAppConfig) unsubRtdbAppConfig();
    if (unsubRtdbModeration) unsubRtdbModeration();
    if (unsubFs) unsubFs();
  };
}

export async function adminAdjustUserCoins(
  targetUserId: string,
  amount: number,
  mode: 'add' | 'deduct' | 'set',
  adminName: string = 'الإدارة',
  note: string = '',
  actorId?: string
): Promise<{ success: boolean; newCoins: number; delta: number }> {
  if (!targetUserId || !Number.isFinite(amount) || amount < 0) {
    return { success: false, newCoins: 0, delta: 0 };
  }
  const cleanAmount = Math.floor(amount);
  let previousCoins = 0;
  let newCoins = 0;

  if (db) {
    const userDocRef = doc(db, 'users', targetUserId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userDocRef);
      previousCoins = snap.exists() ? Number(snap.data()?.coins || 0) : 0;
      if (mode === 'add') {
        newCoins = previousCoins + cleanAmount;
      } else if (mode === 'deduct') {
        newCoins = Math.max(0, previousCoins - cleanAmount);
      } else {
        newCoins = Math.max(0, cleanAmount);
      }
      tx.set(userDocRef, { coins: newCoins, updatedAt: getServerNowMs() }, { merge: true });
    });

    const delta = newCoins - previousCoins;
    const txId = `adm_coins_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const txRecord = {
      id: txId,
      userId: targetUserId,
      type: delta >= 0 ? 'admin_grant' : 'admin_deduct',
      itemName: note || (mode === 'add' ? 'إضافة كوينز من الإدارة' : mode === 'deduct' ? 'خصم كوينز من الإدارة' : 'تعديل رصيد الكوينز من الإدارة'),
      coinsAmount: delta,
      previousBalance: previousCoins,
      newBalance: newCoins,
      amountEgp: 0,
      status: 'approved',
      adminName,
      createdAt: getServerNowMs()
    };
    setDoc(doc(db, 'users', targetUserId, 'transactions', txId), txRecord).catch(() => {});
    setDoc(doc(db, 'transactions', txId), txRecord).catch(() => {});
  }

  if (rtdb) {
    update(ref(rtdb, `presence/${targetUserId}`), { coins: newCoins }).catch(() => {});
    update(ref(rtdb, `users/${targetUserId}/live_profile`), { coins: newCoins, updatedAt: getServerNowMs() }).catch(() => {});
  }

  realtimeSocket.sendAdminAction(targetUserId, { coins: newCoins });
  liveChatBus?.postMessage({
    type: 'ADMIN_USER_UPDATED',
    userId: targetUserId,
    updates: { coins: newCoins }
  });

  const delta = newCoins - previousCoins;
  const resolvedActorId = actorId || currentAuthUid || 'system_admin';
  writeAdminLog({
    action: delta >= 0 ? 'grant_coins' : 'deduct_coins',
    actorId: resolvedActorId,
    actorName: adminName,
    targetUserId,
    reason: note,
    details: `التغيير: ${delta >= 0 ? '+' : ''}${delta} (الرصيد الجديد: ${newCoins})`,
  }).catch(() => {});

  if (resolvedActorId !== targetUserId) {
    const coinsText =
      delta >= 0
        ? `تم إضافة +${Math.abs(delta).toLocaleString()} كوينز إلى رصيدك بواسطة ${adminName} 🪙`
        : `تم خصم ${Math.abs(delta).toLocaleString()} كوينز من رصيدك بواسطة ${adminName} 🪙`;
    sendUserRealtimeNotification({
      targetUserId,
      actorId: resolvedActorId,
      actorName: adminName,
      kind: 'admin_coins',
      message: note ? `${coinsText} • ${note}` : coinsText,
      refId: targetUserId,
    }).catch(() => {});
  }

  return { success: true, newCoins, delta };
}

// ==========================================
// 5. INSTAPAY & MANUAL PAYMENTS INTEGRATION
// ==========================================

export interface InstaPayPaymentOrder {
  orderId: string;
  referenceId: string;
  amountEgp: number;
  coins: number;
  paymentMethod: 'instapay' | 'vodafone_cash' | 'meeza' | 'card';
  mobileNumber?: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  createdAt: number;
}

export type PaymobPaymentOrder = InstaPayPaymentOrder;

export async function executeInstaPayPayment(
  userId: string,
  currentCoins: number,
  coinsToAdd: number,
  priceEgp: number,
  method: 'instapay' | 'vodafone_cash' | 'meeza' | 'card' = 'instapay',
  mobileNumber?: string
): Promise<{ success: boolean; newCoins: number; order: InstaPayPaymentOrder }> {
  const newCoins = currentCoins + coinsToAdd;
  const orderId = `IPA-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const referenceId = `REF-${Math.floor(100000 + Math.random() * 900000)}`;

  const order: InstaPayPaymentOrder = {
    orderId,
    referenceId,
    amountEgp: priceEgp,
    coins: coinsToAdd,
    paymentMethod: method,
    mobileNumber: mobileNumber || 'official_wallet',
    status: 'SUCCESS',
    createdAt: Date.now()
  };

  if (rtdb) {
    try {
      const userCoinsRef = ref(rtdb, `users/${userId}`);
      await update(userCoinsRef, { coins: newCoins });

      // Transaction saved under user's UID path
      const txRef = ref(rtdb, `users/${userId}/transactions/${orderId}`);
      await set(txRef, order);
    } catch (e) {
      console.warn("RTDB write error:", e);
    }
  }

  if (db) {
    try {
      const userDocRef = doc(db, 'users', userId);
      await updateDoc(userDocRef, {
        coins: increment(coinsToAdd)
      });
      const txDocRef = doc(db, 'users', userId, 'transactions', orderId);
      await setDoc(txDocRef, order);
    } catch (e) {
      console.warn("Firestore write error:", e);
    }
  }

  liveChatBus?.postMessage({
    type: 'INSTAPAY_PAYMENT_SUCCESS',
    userId,
    newCoins,
    order
  });

  return { success: true, newCoins, order };
}

export const executePaymobPayment = executeInstaPayPayment;

export interface PendingPaymentOrder {
  id: string;
  userId: string;
  userName?: string;
  senderName?: string;
  amount: number;
  amountEgp?: number;
  note?: string;
  type?: 'coins' | 'vip';
  itemName?: string;
  coins?: number;
  vipTierId?: string;
  durationDays?: number;
  offerType?: 'standard' | 'early_renewal' | 'three_months' | 'upgrade_diff';
  paymentMethod?: 'instapay' | 'vodafone_cash' | 'orange_cash' | 'etisalat_cash' | 'we_pay' | 'e_wallet' | 'fawry';
  senderAccountOrPhone?: string;
  transactionRef?: string;
  screenshotUrl?: string;
  status: 'pending' | 'approved' | 'rejected';
  timestamp: number;
}

export async function submitPaymentRequest(order: {
  userId: string;
  userName: string;
  senderName?: string;
  type: 'coins' | 'vip';
  itemName: string;
  amountEgp: number;
  coinsAmount?: number;
  vipTierId?: string;
  durationDays?: number;
  offerType?: 'standard' | 'early_renewal' | 'three_months' | 'upgrade_diff';
  paymentMethod: 'instapay' | 'vodafone_cash' | 'orange_cash' | 'etisalat_cash' | 'we_pay' | 'e_wallet' | 'fawry';
  senderAccountOrPhone: string;
  transactionRef?: string;
  screenshotUrl?: string;
  note?: string;
}): Promise<{ success: boolean; orderId: string; duplicate?: boolean }> {
  const cleanPhone = (order.senderAccountOrPhone || '').trim();
  const now = Date.now();

  // Only prevent accidental rapid double-click (< 4s) for the exact same package & phone
  try {
    const localSaved = localStorage.getItem('arab_chat_payment_orders');
    if (localSaved) {
      const list: PendingPaymentOrder[] = JSON.parse(localSaved);
      if (
        list.some(
          (o) =>
            o.userId === order.userId &&
            o.type === order.type &&
            o.itemName === order.itemName &&
            o.senderAccountOrPhone === cleanPhone &&
            now - (Number(o.timestamp) || 0) < 4000
        )
      ) {
        return { success: false, orderId: '', duplicate: true };
      }
    }
  } catch {}

  const orderId = `PAY_${now}_${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

  const payload: PendingPaymentOrder = {
    id: orderId,
    userId: order.userId,
    userName: order.userName,
    senderName: (order.senderName || '').trim() || order.userName,
    amount: order.amountEgp,
    amountEgp: order.amountEgp,
    type: order.type,
    itemName: order.itemName,
    ...(typeof order.coinsAmount === 'number' ? { coins: order.coinsAmount } : {}),
    ...(order.vipTierId ? { vipTierId: order.vipTierId } : {}),
    ...(typeof order.durationDays === 'number' ? { durationDays: order.durationDays } : {}),
    ...(order.offerType ? { offerType: order.offerType } : {}),
    paymentMethod: order.paymentMethod as any,
    senderAccountOrPhone: cleanPhone,
    ...(order.transactionRef ? { transactionRef: order.transactionRef.trim() } : {}),
    ...(order.screenshotUrl ? { screenshotUrl: order.screenshotUrl } : {}),
    note: (order.note || `${order.itemName} - ${order.paymentMethod}`).trim(),
    status: 'pending',
    timestamp: now
  };

  // 1. RTDB pending payments collection
  if (rtdb) {
    try {
      const pendingRef = ref(rtdb, `payments_pending/${orderId}`);
      await set(pendingRef, payload);
    } catch (e) {
      console.warn("RTDB submitPaymentRequest notice:", e);
    }
  }

  // 2. Firestore pending payment requests collection
  if (db) {
    try {
      const orderDocRef = doc(db, 'payment_requests', orderId);
      await setDoc(orderDocRef, {
        ...payload,
        createdAt: serverTimestamp()
      });
    } catch (e) {
      console.warn("Firestore submitPaymentRequest notice:", e);
    }
  }

  // 3. Local cache for user requests
  try {
    const localSaved = localStorage.getItem('arab_chat_payment_orders');
    const list: PendingPaymentOrder[] = localSaved ? JSON.parse(localSaved) : [];
    list.unshift(payload);
    localStorage.setItem('arab_chat_payment_orders', JSON.stringify(list.slice(0, 30)));
  } catch {}

  // 4. Notify admin in real time
  liveChatBus?.postMessage({
    type: 'NEW_PAYMENT_REQUEST',
    order: payload
  });

  return { success: true, orderId };
}

export function openPayment(
  amount: number, 
  note: string, 
  customUserId?: string
): Promise<{ success: boolean; url: string; orderId?: string }> {
  const paymentAddress =
    (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_OFFICIAL_INSTAPAY_HANDLE) ||
    'official@shatmasr';
  const userId = customUserId || (auth?.currentUser?.uid) || ("USR_" + Math.floor(Math.random() * 100000));
  const paymentUrl = `instapay://pay?pa=${paymentAddress}&am=${amount}&cu=EGP&tn=${encodeURIComponent(note)}`;

  if (rtdb) {
    const pendingRef = ref(rtdb, 'payments_pending');
    return push(pendingRef, {
      userId: userId,
      amount: amount,
      note: note,
      status: "pending",
      timestamp: Date.now()
    }).then((pushed) => {
      return { success: true, url: paymentUrl, orderId: pushed.key || undefined };
    }).catch(() => {
      return { success: true, url: paymentUrl };
    });
  } else {
    return Promise.resolve({ success: true, url: paymentUrl });
  }
}

export function subscribeToPendingPayments(
  callback: (orders: PendingPaymentOrder[]) => void
): () => void {
  const ordersMap = new Map<string, PendingPaymentOrder>();

  const emitSorted = () => {
    const list = Array.from(ordersMap.values()).sort(
      (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
    );
    callback(list);
  };

  try {
    const raw = localStorage.getItem('arab_chat_payment_orders');
    if (raw) {
      const parsed: PendingPaymentOrder[] = JSON.parse(raw);
      parsed.forEach((o) => {
        if (o && o.id) ordersMap.set(o.id, o);
      });
      if (ordersMap.size > 0) emitSorted();
    }
  } catch {}

  let unsubFirestore: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const payCol = query(collection(db, 'payment_requests'), orderBy('timestamp', 'desc'), limit(50));
      unsubFirestore = onSnapshot(
        payCol,
        (snap) => {
          snap.docs.forEach((d) => {
            const data = d.data() as any;
            ordersMap.set(d.id, {
              id: d.id,
              userId: data.userId || '',
              userName: data.userName || data.senderName || 'عضو شات مصر',
              senderName: data.senderName || data.userName || '',
              amount: Number(data.amount ?? data.amountEgp) || 0,
              amountEgp: Number(data.amountEgp ?? data.amount) || 0,
              note: data.note || '',
              type: data.type,
              itemName: data.itemName,
              coins: typeof data.coins === 'number' ? data.coins : undefined,
              vipTierId: data.vipTierId,
              durationDays: typeof data.durationDays === 'number' ? data.durationDays : undefined,
              offerType: data.offerType,
              paymentMethod: data.paymentMethod,
              senderAccountOrPhone: data.senderAccountOrPhone || '',
              transactionRef: data.transactionRef || '',
              screenshotUrl: data.screenshotUrl || '',
              status: data.status || 'pending',
              timestamp:
                Number(data.timestamp) ||
                (data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now())
            });
          });
          emitSorted();
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'payment_requests');
        }
      );
    } catch {}
  }

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      const pendingRef = ref(rtdb, 'payments_pending');
      unsubRtdb = onValue(pendingRef, (snap) => {
        const val = snap.val();
        if (val) {
          Object.entries(val).forEach(([key, data]: [string, any]) => {
            const existing = ordersMap.get(key);
            ordersMap.set(key, {
              ...existing,
              id: key,
              ...data
            });
          });
          emitSorted();
        }
      });
    } catch {}
  }

  const handleBus = (e: MessageEvent) => {
    if (e.data?.type === 'NEW_PAYMENT_REQUEST' && e.data.order?.id) {
      ordersMap.set(e.data.order.id, e.data.order);
      emitSorted();
    } else if (e.data?.type === 'PAYMENT_APPROVED' && e.data.paymentId) {
      const prev = ordersMap.get(e.data.paymentId);
      if (prev) {
        ordersMap.set(e.data.paymentId, { ...prev, status: 'approved' });
        emitSorted();
      }
    } else if (e.data?.type === 'PAYMENT_REJECTED' && e.data.paymentId) {
      const prev = ordersMap.get(e.data.paymentId);
      if (prev) {
        ordersMap.set(e.data.paymentId, { ...prev, status: 'rejected' });
        emitSorted();
      }
    }
  };
  liveChatBus?.addEventListener('message', handleBus);

  return () => {
    if (unsubFirestore) unsubFirestore();
    if (unsubRtdb) unsubRtdb();
    liveChatBus?.removeEventListener('message', handleBus);
  };
}

function getVipBadgeForTierId(vipTierId?: string): string {
  if (vipTierId === 'vip_diamond') return '💎 ماسي VIP';
  if (vipTierId === 'vip_gold') return '👑 ذهبي VIP';
  if (vipTierId === 'vip_silver') return '🥈 فضي VIP';
  if (vipTierId === 'vip_bronze') return '🥉 برونزي VIP';
  return 'VIP';
}

export async function approvePendingPayment(
  paymentId: string,
  userId: string,
  coinsToAdd: number,
  vipTierId?: string,
  durationDaysArg?: number,
  offerType?: string,
  actor?: { id?: string; name?: string; avatar?: string }
): Promise<void> {
  const now = Date.now();
  const vipDurationDays = durationDaysArg && durationDaysArg > 0 ? durationDaysArg : 30;
  let existingExpiresAt = 0;
  let existingCoinsFs = 0;
  let existingUserName = sharedFsUsersCache.get(userId)?.name || 'عضو شات مصر';
  let existingUserAvatar = sharedFsUsersCache.get(userId)?.avatar || '';
  let existingRole = sharedFsUsersCache.get(userId)?.role || 'member';

  if (db) {
    try {
      const existingUserSnap = await getDoc(doc(db, 'users', userId));
      if (existingUserSnap.exists()) {
        const d = existingUserSnap.data();
        existingExpiresAt = Number(d?.vipExpiresAt || 0);
        existingCoinsFs = Number(d?.coins || 0);
        if (d?.name) existingUserName = String(d.name);
        if (d?.avatar) existingUserAvatar = String(d.avatar);
        if (d?.role) existingRole = d.role as UserRole;
      }
    } catch {}
  }

  const baseStart =
    offerType === 'early_renewal' && existingExpiresAt > now ? existingExpiresAt : now;
  const vipExpiresAt = baseStart + vipDurationDays * 24 * 60 * 60 * 1000;
  const roleMeta = vipTierId ? ROLE_DEFAULT_META[vipTierId] : undefined;
  const tierBadge = vipTierId ? (getVipBadgeForTierId(vipTierId) || roleMeta?.vipBadge) : undefined;
  let updatedCoinsForSocket: number | undefined =
    coinsToAdd > 0 ? existingCoinsFs + coinsToAdd : undefined;
  let alreadyProcessedInFs = false;

  // 1. Update RTDB (payments + users/{userId} rank fields + app_config/user_ranks)
  let rtdbUpdated = false;
  if (rtdb) {
    try {
      const payRef = ref(rtdb, `payments_pending/${paymentId}`);
      await update(payRef, {
        status: 'approved',
        coinsGranted: coinsToAdd,
        vipTierGranted: vipTierId || null,
        vipDurationDays,
        approvedAt: now
      }).catch(() => {});

      const userRef = ref(rtdb, `users/${userId}`);
      const userSnap = await get(userRef).catch(() => null);
      const currentData = userSnap && userSnap.exists() ? userSnap.val() : {};
      const currentCoins = Number(currentData?.coins) || existingCoinsFs;
      const updates: any = { updatedAt: now };
      if (coinsToAdd > 0) {
        updates.coins = currentCoins + coinsToAdd;
        updatedCoinsForSocket = updates.coins;
      }
      if (vipTierId && tierBadge) {
        updates.role = vipTierId;
        updates.vipBadge = tierBadge;
        updates.rank = roleMeta?.rank || tierBadge;
        updates.nameColor = roleMeta?.nameColor || '#D97706';
        updates.frameStyle = roleMeta?.frameStyle || '';
        updates.vipStartedAt = now;
        updates.vipExpiresAt = vipExpiresAt;
        updates.vipDurationDays = vipDurationDays;
      }
      if (Object.keys(updates).length > 1) {
        const res = await Promise.allSettled([
          update(ref(rtdb, `app_config/user_ranks/${userId}`), updates),
          update(ref(rtdb, `users/${userId}/live_profile`), updates),
          update(userRef, updates),
        ]);
        rtdbUpdated = res.some((r) => r.status === 'fulfilled');
      }
    } catch (e) {
      console.warn("Approve payment RTDB error:", e);
    }
  }

  // 2. Update Firestore (Idempotent check before crediting coins)
  let fsUpdated = false;
  let fsErr: any = null;
  if (db) {
    try {
      const payDocRef = doc(db, 'payment_requests', paymentId);
      const existingPaySnap = await getDoc(payDocRef);
      if (existingPaySnap.exists() && existingPaySnap.data()?.status === 'approved') {
        alreadyProcessedInFs = true;
        fsUpdated = true;
      }

      if (!alreadyProcessedInFs) {
        await setDoc(payDocRef, {
          status: 'approved',
          coinsGranted: coinsToAdd,
          vipTierGranted: vipTierId || null,
          vipDurationDays,
          approvedAt: serverTimestamp()
        }, { merge: true });

        const userDocRef = doc(db, 'users', userId);
        const userUpdates: any = {
          updatedAt: serverTimestamp()
        };
        if (coinsToAdd > 0) {
          userUpdates.coins = increment(coinsToAdd);
        }
        if (vipTierId && tierBadge) {
          userUpdates.role = vipTierId;
          userUpdates.vipBadge = tierBadge;
          userUpdates.rank = roleMeta?.rank || tierBadge;
          userUpdates.nameColor = roleMeta?.nameColor || '#D97706';
          userUpdates.frameStyle = roleMeta?.frameStyle || '';
          userUpdates.vipStartedAt = now;
          userUpdates.vipExpiresAt = vipExpiresAt;
          userUpdates.vipDurationDays = vipDurationDays;
        }
        await setDoc(userDocRef, userUpdates, { merge: true });
        fsUpdated = true;

        const txId = `pay_tx_${paymentId}`;
        const txRecord = {
          id: txId,
          paymentId,
          userId,
          type: vipTierId ? 'vip_activation' : 'coins_topup',
          vipTierId: vipTierId || null,
          coinsAmount: coinsToAdd,
          durationDays: vipTierId ? vipDurationDays : 0,
          offerType: offerType || 'standard',
          status: 'approved',
          createdAt: now,
        };
        setDoc(doc(db, 'users', userId, 'transactions', txId), txRecord).catch(() => {});
        setDoc(doc(db, 'transactions', txId), txRecord).catch(() => {});
      }
    } catch (e) {
      fsErr = e;
      console.warn("Approve payment Firestore error:", e);
    }
  }
  if (!fsUpdated && !rtdbUpdated && fsErr) {
    throw fsErr;
  }

  try {
    const raw = localStorage.getItem('arab_chat_payment_orders');
    if (raw) {
      const parsed: PendingPaymentOrder[] = JSON.parse(raw);
      localStorage.setItem(
        'arab_chat_payment_orders',
        JSON.stringify(parsed.map((o) => (o.id === paymentId ? { ...o, status: 'approved' } : o)))
      );
    }
  } catch {}

  const adminSocketUpdates: Partial<User> = {};
  if (typeof updatedCoinsForSocket === 'number') adminSocketUpdates.coins = updatedCoinsForSocket;
  if (vipTierId && tierBadge) {
    adminSocketUpdates.role = vipTierId as User['role'];
    adminSocketUpdates.vipBadge = tierBadge;
    adminSocketUpdates.rank = roleMeta?.rank || tierBadge;
    adminSocketUpdates.nameColor = roleMeta?.nameColor || '#D97706';
    adminSocketUpdates.frameStyle = roleMeta?.frameStyle || '';
    adminSocketUpdates.vipStartedAt = now;
    adminSocketUpdates.vipExpiresAt = vipExpiresAt;
    adminSocketUpdates.vipDurationDays = vipDurationDays;
  }

  if (Object.keys(adminSocketUpdates).length > 0) {
    updateSharedFsUserCache(userId, adminSocketUpdates);
    realtimeSocket.sendAdminAction(userId, adminSocketUpdates);
  }

  const actorId = actor?.id || currentAuthUid || 'system_admin';
  const actorName = actor?.name || 'الإدارة العليا';
  const actorAvatar = actor?.avatar || '';

  if (!alreadyProcessedInFs) {
    writeAdminLog({
      action: vipTierId ? 'approve_vip_payment' : 'approve_coins_payment',
      actorId,
      actorName,
      targetUserId: userId,
      targetUserName: existingUserName,
      details: vipTierId
        ? `تفعيل ${roleMeta?.rank || tierBadge || vipTierId}${coinsToAdd > 0 ? ` + ${coinsToAdd} كوينز` : ''}`
        : `شحن +${coinsToAdd} كوينز`,
    }).catch(() => {});

    if (vipTierId && tierBadge) {
      recordPromotionEvent({
        userId,
        userName: existingUserName,
        userAvatar: existingUserAvatar,
        newRole: vipTierId as UserRole,
        previousRole: existingRole,
        rank: roleMeta?.rank || tierBadge,
        vipBadge: tierBadge,
        nameColor: roleMeta?.nameColor || '#D97706',
        frameStyle: roleMeta?.frameStyle || '',
        actorId,
        actorName,
        source: 'payment_approval',
      }).catch(() => {});

      if (actorId !== userId) {
        sendUserRealtimeNotification({
          targetUserId: userId,
          actorId,
          actorName,
          actorAvatar,
          kind: 'promotion',
          message: `مبروك! تم قبول طلب الترقية وتفعيل "${roleMeta?.rank || tierBadge}"${coinsToAdd > 0 ? ` مع +${coinsToAdd.toLocaleString()} كوينز` : ''} 👑`,
          refId: paymentId,
        }).catch(() => {});
      }
    } else if (coinsToAdd > 0 && actorId !== userId) {
      sendUserRealtimeNotification({
        targetUserId: userId,
        actorId,
        actorName,
        actorAvatar,
        kind: 'admin_coins',
        message: `تمت الموافقة على شحنتك وإضافة +${coinsToAdd.toLocaleString()} كوينز إلى رصيدك 🪙`,
        refId: paymentId,
      }).catch(() => {});
    }
  }

  liveChatBus?.postMessage({
    type: 'PAYMENT_APPROVED',
    userId,
    coinsToAdd,
    vipTierId,
    vipDurationDays,
    vipExpiresAt,
    paymentId
  });
}

export async function rejectPendingPayment(
  paymentId: string,
  reason?: string,
  actor?: { id?: string; name?: string }
): Promise<void> {
  const now = Date.now();
  if (rtdb) {
    try {
      const payRef = ref(rtdb, `payments_pending/${paymentId}`);
      await update(payRef, {
        status: 'rejected',
        rejectReason: reason || 'لم يتم تأكيد وصول الحوالة',
        rejectedAt: now
      });
    } catch (e) {
      console.warn("Reject payment error:", e);
    }
  }

  if (db) {
    try {
      const payDocRef = doc(db, 'payment_requests', paymentId);
      await setDoc(payDocRef, {
        status: 'rejected',
        rejectReason: reason || 'لم يتم تأكيد وصول الحوالة',
        rejectedAt: serverTimestamp()
      }, { merge: true });
    } catch {}
  }

  writeAdminLog({
    action: 'reject_payment',
    actorId: actor?.id || currentAuthUid || 'system_admin',
    actorName: actor?.name || 'الإدارة العليا',
    details: `رفض طلب شحن #${paymentId}`,
    reason: reason || 'لم يتم تأكيد وصول الحوالة',
  }).catch(() => {});

  liveChatBus?.postMessage({
    type: 'PAYMENT_REJECTED',
    paymentId
  });
}

if (typeof window !== 'undefined') {
  (window as any).openPayment = openPayment;
}

// ==========================================
// 6. FRIEND REQUESTS & BADGES & RATINGS
// ==========================================

const activePendingReqIdsByPair = new Map<string, Set<string>>();

function clearSeenFriendRequestAlert(userId: string, requestId: string) {
  if (!userId || !requestId) return;
  try {
    const key = `shat_masr_seen_friend_requests_${userId}`;
    const raw = localStorage.getItem(key);
    const ids = raw ? JSON.parse(raw) : [];
    if (Array.isArray(ids)) {
      localStorage.setItem(key, JSON.stringify(ids.filter((id) => id !== requestId)));
    }
  } catch {}
}

function trackPendingRequestId(senderId: string, receiverId: string, reqId: string) {
  if (!senderId || !receiverId || !reqId) return;
  const pairKey = `${senderId}_${receiverId}`;
  const setForPair = activePendingReqIdsByPair.get(pairKey) || new Set<string>();
  setForPair.add(reqId);
  activePendingReqIdsByPair.set(pairKey, setForPair);
}

export async function sendFriendRequest(
  sender: User,
  receiverId: string,
  receiverName?: string
): Promise<boolean> {
  if (!sender?.id || !receiverId || sender.id === receiverId) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const now = getServerNowMs();
  const reqId = `freq_${sender.id}_${receiverId}`;
  const senderName = sender.name || 'عضو شات مصر';
  const senderAvatar = sender.avatar || '';
  let resolvedTargetName = (receiverName || '').trim() || 'عضو شات مصر';
  const req: FriendRequest = {
    id: reqId,
    fromUid: sender.id,
    fromId: sender.id,
    fromUserId: sender.id,
    fromName: senderName,
    fromPhoto: senderAvatar,
    fromAvatar: senderAvatar,
    toUid: receiverId,
    toId: receiverId,
    toUserId: receiverId,
    senderId: sender.id,
    senderName,
    senderAvatar,
    receiverId,
    timestamp: now,
    createdAt: now,
    status: 'pending'
  } as FriendRequest;

  trackPendingRequestId(sender.id, receiverId, reqId);

  const localCooldownKey = `shat_masr_freq_cooldown_${sender.id}_${receiverId}`;
  try {
    const cooldownRaw = localStorage.getItem(localCooldownKey);
    if (cooldownRaw && now - Number(cooldownRaw) < 24 * 60 * 60 * 1000) {
      throw new Error('FRIEND_COOLDOWN_24H');
    }
  } catch (err: any) {
    if (err?.message === 'FRIEND_COOLDOWN_24H') throw err;
  }

  if (sender.blockedUsers?.includes(receiverId)) {
    throw new Error('BLOCKED_USER');
  }

  // Fast RTDB pre-check so already-friends or 24h declined cooldown are respected immediately without blocking on slow Firestore
  if (rtdb) {
    try {
      const [rtdbFriendSnap, rtdbExistingSnap] = await Promise.race([
        Promise.all([
          get(ref(rtdb, `friends/${sender.id}/${receiverId}`)).catch(() => null),
          get(ref(rtdb, `friendRequests/${receiverId}/${reqId}`)).catch(() => null),
        ]),
        new Promise<[null, null]>((resolve) => setTimeout(() => resolve([null, null]), 1200)),
      ]);
      if (rtdbFriendSnap?.exists()) {
        return true;
      }
      if (rtdbExistingSnap?.exists()) {
        const existingVal = rtdbExistingSnap.val() || {};
        if ((existingVal.status === 'declined' || existingVal.status === 'rejected')) {
          const respondedMs = resolveTimestampMs(existingVal.respondedAt ?? existingVal.rejectedAt) ?? 0;
          if (respondedMs > 0 && now - respondedMs < 24 * 60 * 60 * 1000) {
            try {
              localStorage.setItem(localCooldownKey, String(respondedMs));
            } catch {}
            throw new Error('FRIEND_COOLDOWN_24H');
          }
        }
      }
    } catch (err: any) {
      if (err?.message === 'FRIEND_COOLDOWN_24H') throw err;
    }
  }

  // Fast non-blocking Firestore pre-check (bounded to 1400ms and skipped if quota-exceeded)
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const fsCheckPromise = Promise.all([
        getDoc(doc(db, 'users', sender.id, 'friends', receiverId)).catch(() => null),
        getDoc(doc(db, 'friends', sender.id, 'items', receiverId)).catch(() => null),
        getDoc(doc(db, 'friendRequests', reqId)).catch(() => null),
        getDoc(doc(db, 'friendRequests', `freq_${receiverId}_${sender.id}`)).catch(() => null),
        getDoc(doc(db, 'users', sender.id)).catch(() => null),
        getDoc(doc(db, 'users', receiverId)).catch(() => null),
      ]);
      const snaps = await Promise.race([
        fsCheckPromise,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1400)),
      ]);
      if (snaps) {
        const [friendSnap, canonicalFriendSnap, existingReqSnap, reverseReqSnap, senderSnap, receiverSnap] = snaps;
        const receiverDocName = String(receiverSnap?.data()?.name || '').trim();
        if (receiverDocName && resolvedTargetName === 'عضو شات مصر') {
          resolvedTargetName = receiverDocName;
        }
        const senderBlocked: string[] = Array.isArray(senderSnap?.data()?.blockedUsers) ? senderSnap!.data()!.blockedUsers : [];
        const receiverBlocked: string[] = Array.isArray(receiverSnap?.data()?.blockedUsers) ? receiverSnap!.data()!.blockedUsers : [];
        if (senderBlocked.includes(receiverId) || receiverBlocked.includes(sender.id)) {
          throw new Error('BLOCKED_USER');
        }
        if (friendSnap?.exists() || canonicalFriendSnap?.exists()) {
          return true;
        }
        if (existingReqSnap?.exists()) {
          const reqData = existingReqSnap.data();
          if (reqData?.status === 'declined' || reqData?.status === 'rejected') {
            const respondedMs =
              resolveTimestampMs(reqData.respondedAtMs) ||
              resolveTimestampMs(reqData.respondedAt) ||
              resolveTimestampMs(reqData.updatedAt) ||
              0;
            if (respondedMs > 0 && now - respondedMs < 24 * 60 * 60 * 1000) {
              try {
                localStorage.setItem(localCooldownKey, String(respondedMs));
              } catch {}
              throw new Error('FRIEND_COOLDOWN_24H');
            }
          }
        }
        if (reverseReqSnap?.exists() && reverseReqSnap.data()?.status === 'pending') {
          return true;
        }
      }
    } catch (err: any) {
      if (err?.message === 'FRIEND_COOLDOWN_24H' || err?.message === 'BLOCKED_USER') {
        throw err;
      }
    }
  }

  // Persist to at least one server-side source before reporting success.
  let rtdbPersisted = false;
  let firestorePersisted = false;

  // 1. Write immediately to Firebase RTDB `/friendRequests` so recipient receives it in real time via onValue
  if (rtdb) {
    try {
      const rtdbReqPayload = {
        id: reqId,
        fromUid: sender.id,
        fromId: sender.id,
        fromUserId: sender.id,
        fromName: senderName,
        fromPhoto: senderAvatar,
        fromAvatar: senderAvatar,
        toUid: receiverId,
        toId: receiverId,
        toUserId: receiverId,
        toName: resolvedTargetName,
        senderId: sender.id,
        senderName,
        senderAvatar,
        receiverId,
        status: 'pending',
        createdAt: now,
        timestamp: now,
      };
      const rtdbWriteResults = await Promise.allSettled([
        set(ref(rtdb, `friendRequests/${receiverId}/${reqId}`), rtdbReqPayload),
        set(ref(rtdb, `friendRequests/${reqId}`), rtdbReqPayload).catch(() => {}),
        set(ref(rtdb, `users/${sender.id}/outgoing_friend_requests/${receiverId}`), {
          id: reqId,
          fromId: sender.id,
          fromUserId: sender.id,
          toId: receiverId,
          toUserId: receiverId,
          receiverId,
          fromName: senderName,
          toName: resolvedTargetName,
          status: 'pending',
          createdAt: now,
        }),
      ]);
      if (rtdbWriteResults[0]?.status === 'fulfilled') rtdbPersisted = true;
    } catch {}
  }

  // 2. Best-effort Firestore mirror (skipped when quota exceeded, non-blocking)
  if (db && !isFirestoreQuotaExceeded) {
    const firestoreReqPayload = {
      id: reqId,
      fromUid: sender.id,
      fromId: sender.id,
      fromUserId: sender.id,
      fromName: senderName,
      fromPhoto: senderAvatar,
      fromAvatar: senderAvatar,
      toUid: receiverId,
      toId: receiverId,
      toUserId: receiverId,
      toName: resolvedTargetName,
      senderId: sender.id,
      senderName,
      senderAvatar,
      receiverId,
      status: 'pending',
      respondedAt: null,
      requestNonce: `${now}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now,
      createdAtMs: now,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    const firestoreWriteResults = await Promise.allSettled([
      setDoc(doc(db, 'friendRequests', reqId), firestoreReqPayload),
      setDoc(doc(db, 'friendRequests', receiverId, 'requests', reqId), firestoreReqPayload),
    ]);
    firestorePersisted = firestoreWriteResults.some((result) => result.status === 'fulfilled');
  }

  if (!rtdbPersisted && !firestorePersisted) {
    try {
      const pendingKey = `friendRequests_${receiverId}`;
      const cached: FriendRequest[] = JSON.parse(localStorage.getItem(pendingKey) || '[]');
      localStorage.setItem(
        pendingKey,
        JSON.stringify(cached.filter((item) => item.id !== reqId && (item.senderId || item.fromId || item.fromUid) !== sender.id))
      );
    } catch {}
    throw new Error('FRIEND_REQUEST_SAVE_FAILED');
  }

  // Local cache is only updated after a server-side write has succeeded.
  try {
    const pendingKey = `friendRequests_${receiverId}`;
    const cached: FriendRequest[] = JSON.parse(localStorage.getItem(pendingKey) || '[]');
    const next = cached.filter((item) => (item.senderId || item.fromId || item.fromUid) !== sender.id && item.id !== reqId);
    next.unshift(req);
    localStorage.setItem(pendingKey, JSON.stringify(next));
  } catch {}

  fetchWithFirebaseAuth('/api/friend-requests/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ request: req }),
  }).then(async (response) => {
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      console.warn('[FriendRequest] Server sync rejected:', payload?.error || response.status);
    }
  }).catch((error) => console.warn('[FriendRequest] Server sync failed:', error));

  realtimeSocket.sendFriendRequest(req);
  liveChatBus?.postMessage({
    type: 'NEW_FRIEND_REQUEST',
    request: req
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', {
      detail: { type: 'NEW_FRIEND_REQUEST', request: req }
    }));
  }

  sendUserRealtimeNotification({
    targetUserId: receiverId,
    actorId: sender.id,
    actorName: senderName,
    actorAvatar: senderAvatar,
    kind: 'friend_request',
    message: `أرسل لك ${senderName} طلب صداقة جديد 🤝`,
    refId: reqId,
    dedupeKey: `freq_${sender.id}_${receiverId}`
  }).catch(() => {});

  return true;
}

export function subscribeToFriendRequests(
  userId: string,
  onRequests: (reqs: FriendRequest[]) => void
): () => void {
  if (!userId) {
    onRequests([]);
    return () => {};
  }
  const localKey = `friendRequests_${userId}`;
  const resolvedLocalKey = `resolved_friend_reqs_${userId}`;
  const toIdMap = new Map<string, FriendRequest>();
  const toUidMap = new Map<string, FriendRequest>();
  const receiverIdMap = new Map<string, FriendRequest>();
  const subColMap = new Map<string, FriendRequest>();
  const rtdbReqMap = new Map<string, FriendRequest>();
  const apiReqMap = new Map<string, FriendRequest>();
  const socketMap = new Map<string, FriendRequest>();
  const localSeedMap = new Map<string, FriendRequest>();
  const firestoreLegacyFriendsSet = new Set<string>();
  const firestoreCanonicalFriendsSet = new Set<string>();
  const rtdbLegacyFriendsSet = new Set<string>();
  const rtdbCanonicalFriendsSet = new Set<string>();
  const resolvedAtById = new Map<string, number>();
  const resolvedAtBySender = new Map<string, number>();
  const resolvedRecordedAt = new Map<string, number>();
  let hasServerSnapshot = false;
  let hasFriendsServerSnapshot = false;
  let prevFirestoreFriends = new Set<string>();

  const loadResolvedCache = () => {
    try {
      const raw = localStorage.getItem(resolvedLocalKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const fallbackTs = Math.max(0, getServerNowMs() - 10000);
      if (parsed?.idsMap && typeof parsed.idsMap === 'object') {
        Object.entries(parsed.idsMap).forEach(([id, ts]) => {
          if (id && typeof ts === 'number' && Number.isFinite(ts)) {
            resolvedAtById.set(id, ts);
          }
        });
      } else if (Array.isArray(parsed?.ids)) {
        parsed.ids.forEach((id: string) => id && resolvedAtById.set(id, fallbackTs));
      }
      if (parsed?.sendersMap && typeof parsed.sendersMap === 'object') {
        Object.entries(parsed.sendersMap).forEach(([id, ts]) => {
          if (id && typeof ts === 'number' && Number.isFinite(ts)) {
            resolvedAtBySender.set(id, ts);
          }
        });
      } else if (Array.isArray(parsed?.senderIds)) {
        parsed.senderIds.forEach((id: string) => id && resolvedAtBySender.set(id, fallbackTs));
      }
    } catch {}
  };

  const persistResolvedCache = () => {
    try {
      const trimMap = (m: Map<string, number>) => {
        const entries = Array.from(m.entries()).slice(-250);
        return Object.fromEntries(entries);
      };
      localStorage.setItem(
        resolvedLocalKey,
        JSON.stringify({
          idsMap: trimMap(resolvedAtById),
          sendersMap: trimMap(resolvedAtBySender),
        })
      );
    } catch {}
  };

  const isSuppressedByResolution = (reqId: string, senderId: string, createdMs: number): boolean => {
    const idResolvedAt = resolvedAtById.get(reqId) || 0;
    const senderResolvedAt = senderId ? (resolvedAtBySender.get(senderId) || 0) : 0;
    const latestResolvedAt = Math.max(idResolvedAt, senderResolvedAt);
    if (latestResolvedAt <= 0) return false;
    // A request created strictly after the resolution timestamp (+1.5s skew tolerance) is a brand-new re-request
    if (createdMs > latestResolvedAt + 1500) {
      resolvedAtById.delete(reqId);
      if (senderId) resolvedAtBySender.delete(senderId);
      persistResolvedCache();
      return false;
    }
    return true;
  };

  loadResolvedCache();

  const localFriendsSet = new Set<string>();
  const syncLocalFriendsSet = () => {
    localFriendsSet.clear();
    try {
      const friendsRaw = localStorage.getItem(`user_friends_${userId}`);
      if (friendsRaw) {
        const parsedFriends: Friend[] = JSON.parse(friendsRaw);
        parsedFriends.forEach((f) => {
          if (f.id) localFriendsSet.add(f.id);
          if (f.friendId) localFriendsSet.add(f.friendId);
        });
      }
    } catch {}
  };
  syncLocalFriendsSet();

  const isAlreadyFriend = (senderId: string): boolean => {
    if (hasFriendsServerSnapshot) {
      return (
        firestoreLegacyFriendsSet.has(senderId) ||
        firestoreCanonicalFriendsSet.has(senderId) ||
        rtdbCanonicalFriendsSet.has(senderId)
      );
    }
    return (
      firestoreLegacyFriendsSet.has(senderId) ||
      firestoreCanonicalFriendsSet.has(senderId) ||
      rtdbCanonicalFriendsSet.has(senderId) ||
      rtdbLegacyFriendsSet.has(senderId) ||
      localFriendsSet.has(senderId)
    );
  };

  let lastEmittedSignature = '';
  const emit = () => {
    const combinedById = new Map<string, FriendRequest>();
    const sources = hasServerSnapshot
      ? [socketMap, apiReqMap, rtdbReqMap, receiverIdMap, toIdMap, toUidMap, subColMap]
      : [localSeedMap, socketMap, apiReqMap, rtdbReqMap, receiverIdMap, toIdMap, toUidMap, subColMap];
    sources.forEach((source) => {
      source.forEach((req, id) => {
        const sId = req?.fromUid || req?.fromId || req?.senderId;
        if (!req || req.status !== 'pending' || !sId || sId === userId) return;
        const createdMs = req.timestamp || req.createdAt || 0;
        if (isSuppressedByResolution(id, sId, createdMs)) return;
        if (!isAlreadyFriend(sId)) {
          combinedById.set(id, req);
        }
      });
    });

    const bySender = new Map<string, FriendRequest>();
    combinedById.forEach((req) => {
      const sId = req.fromUid || req.fromId || req.senderId || '';
      if (!sId) return;
      const existing = bySender.get(sId);
      const reqTs = req.timestamp || req.createdAt || 0;
      const existingTs = existing ? (existing.timestamp || existing.createdAt || 0) : 0;
      if (!existing || reqTs >= existingTs) {
        bySender.set(sId, req);
      }
    });

    const list = Array.from(bySender.values()).sort(
      (a, b) => (b.timestamp || b.createdAt || 0) - (a.timestamp || a.createdAt || 0)
    );
    const sig = list.map((r) => `${r.id}:${r.senderId}:${r.senderName}:${r.timestamp || r.createdAt || 0}`).join('|');
    if (sig === lastEmittedSignature && lastEmittedSignature !== '') {
      return;
    }
    lastEmittedSignature = sig;
    try {
      localStorage.setItem(localKey, JSON.stringify(list));
    } catch {}
    onRequests(list);
  };

  try {
    const stored = localStorage.getItem(localKey);
    const parsed: FriendRequest[] = stored ? JSON.parse(stored) : [];
    parsed.forEach((r) => {
      if (r && r.id && r.status === 'pending') localSeedMap.set(r.id, r);
    });
  } catch {}
  emit();

  const fetchFriendRequestsFromRest = () => {
    if (typeof fetch !== 'function' || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    fetchWithFirebaseAuth(`/api/friend-requests/${encodeURIComponent(userId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (!res?.ok || !Array.isArray(res.requests)) return;
        apiReqMap.clear();
        res.requests.forEach((raw: any) => {
          const sId = String(raw?.fromUid || raw?.fromId || raw?.senderId || '');
          const rId = String(raw?.toUid || raw?.toId || raw?.receiverId || userId);
          if (!raw?.id || !sId || sId === userId || raw.status !== 'pending') return;
          const createdMs = resolveTimestampMs(raw.timestamp ?? raw.createdAtMs ?? raw.createdAt) ?? getServerNowMs();
          if (isSuppressedByResolution(raw.id, sId, createdMs)) return;
          trackPendingRequestId(sId, rId, raw.id);
          const sName = raw.fromName || raw.senderName || 'عضو شات مصر';
          const sAvatar = raw.fromPhoto || raw.fromAvatar || raw.senderAvatar || '';
          apiReqMap.set(raw.id, {
            id: raw.id,
            fromUid: sId,
            fromId: sId,
            fromName: sName,
            fromPhoto: sAvatar,
            fromAvatar: sAvatar,
            toUid: rId,
            toId: rId,
            senderId: sId,
            senderName: sName,
            senderAvatar: sAvatar,
            receiverId: rId,
            status: 'pending',
            timestamp: createdMs,
            createdAt: createdMs,
          });
        });
        emit();
      })
      .catch(() => {});
  };
  fetchFriendRequestsFromRest();

  // Firestore listeners on `friendRequests` (`toUid`, `toId`, `receiverId`, `friendRequests/{userId}/requests`) + friends collections
  let unsubToId: (() => void) | null = null;
  let unsubSubCol: (() => void) | null = null;
  let unsubFriendsCheck: (() => void) | null = null;
  let unsubCanonicalFriendsCheck: (() => void) | null = null;

  const clearSuppressedId = (reqId: string) => {
    socketMap.delete(reqId);
    localSeedMap.delete(reqId);
    toUidMap.delete(reqId);
    toIdMap.delete(reqId);
    receiverIdMap.delete(reqId);
    subColMap.delete(reqId);
    rtdbReqMap.delete(reqId);
    apiReqMap.delete(reqId);
  };

  const handleReqSnapshot = (
    snap: any,
    targetMap: Map<string, FriendRequest>
  ) => {
    if (snap.metadata?.fromCache && snap.empty && localSeedMap.size > 0 && !hasServerSnapshot) {
      return;
    }
    if (!snap.metadata?.fromCache) {
      hasServerSnapshot = true;
    }
    targetMap.clear();
    let resolvedChanged = false;
    snap.docs.forEach((docSnap: QueryDocumentSnapshot<DocumentData>) => {
      const data = docSnap.data({ serverTimestamps: 'estimate' }) || {};
      const sId = String(data.fromUid || data.fromId || data.senderId || '');
      const rId = String(data.toUid || data.toId || data.receiverId || userId);
      if (!sId || sId === userId) return;
      const createdMs =
        resolveTimestampMs(data.timestamp) ??
        resolveTimestampMs(data.createdAtMs) ??
        resolveTimestampMs(data.createdAt) ??
        0;
      if (data.status === 'pending') {
        if (!snap.metadata?.fromCache && !data.respondedAt) {
          const localRecordedMs = Math.max(
            resolvedRecordedAt.get(docSnap.id) || 0,
            resolvedRecordedAt.get(sId) || 0
          );
          if (!localRecordedMs || Date.now() - localRecordedMs >= 15000) {
            if (resolvedAtById.delete(docSnap.id) || resolvedAtBySender.delete(sId)) {
              resolvedChanged = true;
            }
          }
        }
        if (isSuppressedByResolution(docSnap.id, sId, createdMs)) return;
        trackPendingRequestId(sId, rId, docSnap.id);
        const sName = data.fromName || data.senderName || 'عضو شات مصر';
        const sAvatar = data.fromPhoto || data.fromAvatar || data.senderAvatar || '';
        targetMap.set(docSnap.id, {
          id: docSnap.id,
          fromUid: sId,
          fromId: sId,
          fromName: sName,
          fromPhoto: sAvatar,
          fromAvatar: sAvatar,
          toUid: rId,
          toId: rId,
          senderId: sId,
          senderName: sName,
          senderAvatar: sAvatar,
          receiverId: rId,
          status: 'pending',
          timestamp: createdMs,
          createdAt: createdMs
        });
      } else {
        const respondedMs =
          resolveTimestampMs(data.respondedAt ?? data.updatedAt ?? data.timestamp) ??
          resolveTimestampMs(data.createdAtMs) ??
          0;
        const prevResolved = resolvedAtById.get(docSnap.id) || 0;
        if (respondedMs > prevResolved) {
          resolvedAtById.set(docSnap.id, respondedMs);
          resolvedChanged = true;
        }
        clearSuppressedId(docSnap.id);
      }
    });
    if (resolvedChanged) {
      persistResolvedCache();
    }
    emit();
  };

  const syncFriendsResolutionAfterRemoval = (nextCombined: Set<string>) => {
    let resolvedChanged = false;
    prevFirestoreFriends.forEach((oldFid) => {
      if (!nextCombined.has(oldFid)) {
        resolvedAtBySender.delete(oldFid);
        resolvedAtById.delete(`freq_${oldFid}_${userId}`);
        resolvedChanged = true;
      }
    });
    if (resolvedChanged) persistResolvedCache();
    prevFirestoreFriends = nextCombined;
  };

  if (db && !isFirestoreQuotaExceeded) {
    try {
      unsubSubCol = onSnapshot(
        query(collection(db, 'friendRequests', userId, 'requests'), limit(30)),
        (snap) => handleReqSnapshot(snap, subColMap),
        (err) => {
          if (isQuotaExhaustedError(err)) handleFirestoreError(err, OperationType.LIST, `friendRequests/${userId}/requests`);
        }
      );
    } catch {}
    try {
      unsubToId = onSnapshot(
        query(collection(db, 'friendRequests'), where('toId', '==', userId), limit(30)),
        (snap) => handleReqSnapshot(snap, toIdMap),
        (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
      );
    } catch {}
    try {
      unsubFriendsCheck = onSnapshot(
        query(collection(db, 'users', userId, 'friends'), limit(80)),
        (snap) => {
          firestoreLegacyFriendsSet.clear();
          snap.docs.forEach((d) => {
            firestoreLegacyFriendsSet.add(d.id);
            const data = d.data() || {};
            if (data.friendId) firestoreLegacyFriendsSet.add(String(data.friendId));
          });
          const nextCombined = new Set([...firestoreLegacyFriendsSet, ...firestoreCanonicalFriendsSet]);
          syncFriendsResolutionAfterRemoval(nextCombined);
          if (!snap.metadata?.fromCache) {
            hasFriendsServerSnapshot = true;
            localFriendsSet.clear();
            nextCombined.forEach((id) => localFriendsSet.add(id));
          }
          emit();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `users/${userId}/friends`)
      );
    } catch {}
    try {
      unsubCanonicalFriendsCheck = onSnapshot(
        query(collection(db, 'friends', userId, 'items'), limit(80)),
        (snap) => {
          firestoreCanonicalFriendsSet.clear();
          snap.docs.forEach((d) => {
            firestoreCanonicalFriendsSet.add(d.id);
            const data = d.data() || {};
            if (data.friendId) firestoreCanonicalFriendsSet.add(String(data.friendId));
          });
          const nextCombined = new Set([...firestoreLegacyFriendsSet, ...firestoreCanonicalFriendsSet]);
          syncFriendsResolutionAfterRemoval(nextCombined);
          if (!snap.metadata?.fromCache) {
            hasFriendsServerSnapshot = true;
            localFriendsSet.clear();
            nextCombined.forEach((id) => localFriendsSet.add(id));
          }
          emit();
        },
        (err) => {
          if (isQuotaExhaustedError(err)) handleFirestoreError(err, OperationType.LIST, `friends/${userId}/items`);
        }
      );
    } catch {}
  }

  // Firebase RTDB real-time listener on unified `friendRequests/{userId}` + `friendRequests` root fallback
  let unsubRtdbCanonicalReqs: (() => void) | null = null;
  let unsubRtdbRootReqs: (() => void) | null = null;
  let unsubRtdbCanonicalFriends: (() => void) | null = null;
  let unsubRtdbLegacyFriends: (() => void) | null = null;
  const rtdbFlatReqMap = new Map<string, FriendRequest>();

  const parseRtdbSingleEntry = (reqId: string, raw: any, targetMap: Map<string, FriendRequest>): boolean => {
    let resolvedChanged = false;
    const sId = String(raw.fromUid || raw.fromId || raw.fromUserId || raw.senderId || '');
    const rId = String(raw.toUid || raw.toId || raw.toUserId || raw.receiverId || userId);
    if (!sId || sId === userId || rId !== userId) return false;
    const createdMs =
      resolveTimestampMs(raw.timestamp ?? raw.createdAt ?? raw.createdAtMs) ?? getServerNowMs();
    if (raw.status === 'pending') {
      const localRecordedMs = Math.max(
        resolvedRecordedAt.get(reqId) || 0,
        resolvedRecordedAt.get(sId) || 0
      );
      if (!raw.respondedAt && (!localRecordedMs || Date.now() - localRecordedMs >= 15000)) {
        if (resolvedAtById.delete(reqId) || resolvedAtBySender.delete(sId)) {
          resolvedChanged = true;
        }
      }
      if (isSuppressedByResolution(reqId, sId, createdMs)) return resolvedChanged;
      trackPendingRequestId(sId, rId, reqId);
      const sName = raw.fromName || raw.senderName || 'عضو شات مصر';
      const sAvatar = raw.fromPhoto || raw.fromAvatar || raw.senderAvatar || '';
      targetMap.set(reqId, {
        id: reqId,
        fromUid: sId,
        fromId: sId,
        fromName: sName,
        fromPhoto: sAvatar,
        fromAvatar: sAvatar,
        toUid: rId,
        toId: rId,
        senderId: sId,
        senderName: sName,
        senderAvatar: sAvatar,
        receiverId: rId,
        status: 'pending',
        timestamp: createdMs,
        createdAt: createdMs,
      });
    } else {
      const respondedMs =
        resolveTimestampMs(raw.respondedAt ?? raw.acceptedAt ?? raw.rejectedAt ?? raw.updatedAt ?? createdMs) ?? createdMs;
      const prevResolved = resolvedAtById.get(reqId) || 0;
      if (respondedMs > prevResolved) {
        resolvedAtById.set(reqId, respondedMs);
        resolvedChanged = true;
      }
      clearSuppressedId(reqId);
    }
    return resolvedChanged;
  };

  const syncMergedRtdbReqMap = () => {
    rtdbFlatReqMap.forEach((v, k) => {
      if (!rtdbReqMap.has(k)) rtdbReqMap.set(k, v);
    });
    emit();
  };

  const parseRtdbRequestsSnap = (snap: any, targetMap: Map<string, FriendRequest>) => {
    targetMap.clear();
    const val = snap.val();
    let resolvedChanged = false;
    if (val && typeof val === 'object') {
      Object.entries(val).forEach(([reqId, raw]: [string, any]) => {
        if (!raw || typeof raw !== 'object') return;
        if (parseRtdbSingleEntry(reqId, raw, targetMap)) {
          resolvedChanged = true;
        }
      });
    }
    if (resolvedChanged) persistResolvedCache();
    syncMergedRtdbReqMap();
  };

  if (rtdb) {
    try {
      unsubRtdbCanonicalReqs = onValue(
        ref(rtdb, `friendRequests/${userId}`),
        (snap) => {
          hasServerSnapshot = true;
          parseRtdbRequestsSnap(snap, rtdbReqMap);
        },
        () => {}
      );
    } catch {}
    try {
      unsubRtdbRootReqs = onValue(
        ref(rtdb, 'friendRequests'),
        (snap) => {
          hasServerSnapshot = true;
          rtdbFlatReqMap.clear();
          const val = snap.val();
          let resolvedChanged = false;
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([key, entry]: [string, any]) => {
              if (!entry || typeof entry !== 'object') return;
              if (entry.fromId || entry.fromUid || entry.fromUserId || entry.senderId) {
                if (parseRtdbSingleEntry(String(entry.id || key), entry, rtdbFlatReqMap)) {
                  resolvedChanged = true;
                }
              } else if (key === userId) {
                Object.entries(entry).forEach(([subId, subRaw]: [string, any]) => {
                  if (subRaw && typeof subRaw === 'object') {
                    if (parseRtdbSingleEntry(String(subRaw.id || subId), subRaw, rtdbFlatReqMap)) {
                      resolvedChanged = true;
                    }
                  }
                });
              }
            });
          }
          if (resolvedChanged) persistResolvedCache();
          syncMergedRtdbReqMap();
        },
        () => {}
      );
    } catch {}
    try {
      unsubRtdbCanonicalFriends = onValue(
        ref(rtdb, `friends/${userId}`),
        (snap) => {
          rtdbCanonicalFriendsSet.clear();
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.keys(val).forEach((fid) => {
              if (fid) rtdbCanonicalFriendsSet.add(fid);
            });
          }
          emit();
        },
        () => {}
      );
    } catch {}
    try {
      unsubRtdbLegacyFriends = onValue(
        ref(rtdb, `users/${userId}/friends`),
        (snap) => {
          rtdbLegacyFriendsSet.clear();
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.keys(val).forEach((fid) => {
              if (fid) rtdbLegacyFriendsSet.add(fid);
            });
          }
          emit();
        },
        () => {}
      );
    } catch {}
  }

  // Real-time Socket listener (instant UI feedback)
  const unsubSocket = realtimeSocket.subscribeToFriendRequests((req) => {
    const targetId = req?.toUid || req?.toId || req?.receiverId;
    const sId = req?.fromUid || req?.fromId || req?.senderId;
    if (req && targetId === userId && req.status === 'pending' && sId && sId !== userId) {
      const createdMs = resolveTimestampMs(req.timestamp ?? (req as any).createdAtMs ?? req.createdAt) ?? getServerNowMs();
      if (sId) resolvedAtBySender.delete(sId);
      resolvedAtById.delete(req.id);
      resolvedAtById.delete(`freq_${sId}_${targetId}`);
      persistResolvedCache();
      trackPendingRequestId(sId, targetId, req.id);
      const sName = req.fromName || req.senderName || 'عضو شات مصر';
      const sAvatar = req.fromPhoto || req.fromAvatar || req.senderAvatar || '';
      socketMap.set(req.id, {
        ...req,
        fromUid: sId,
        fromId: sId,
        fromName: sName,
        fromPhoto: sAvatar,
        fromAvatar: sAvatar,
        toUid: targetId,
        toId: targetId,
        senderId: sId,
        senderName: sName,
        senderAvatar: sAvatar,
        receiverId: targetId,
        timestamp: createdMs,
        createdAt: createdMs
      });
      emit();
    }
  });

  const unsubReconnect = realtimeSocket.subscribeToReconnectSuccess(() => {
    fetchFriendRequestsFromRest();
  });

  const unsubFriendEvents = realtimeSocket.subscribeToFriendEvents((ev) => {
    if (ev.type === 'FRIEND_REMOVED' && (ev.userId === userId || ev.friendId === userId)) {
      const fid = ev.userId === userId ? ev.friendId : ev.userId;
      if (fid) {
        localFriendsSet.delete(fid);
        firestoreLegacyFriendsSet.delete(fid);
        firestoreCanonicalFriendsSet.delete(fid);
        rtdbCanonicalFriendsSet.delete(fid);
        rtdbLegacyFriendsSet.delete(fid);
        resolvedAtBySender.delete(fid);
        resolvedAtById.delete(`freq_${fid}_${userId}`);
        persistResolvedCache();
        emit();
      }
    } else if (ev.type === 'FRIEND_ACCEPTED' && (ev.userId === userId || ev.friendId === userId)) {
      const fid = ev.userId === userId ? ev.friendId : ev.userId;
      if (fid) {
        localFriendsSet.add(fid);
        firestoreCanonicalFriendsSet.add(fid);
        const nowTs = getServerNowMs();
        resolvedAtBySender.set(fid, nowTs);
        resolvedAtById.set(`freq_${fid}_${userId}`, nowTs);
        persistResolvedCache();
        [toUidMap, subColMap, toIdMap, receiverIdMap, rtdbReqMap, apiReqMap, socketMap, localSeedMap].forEach((m) => {
          Array.from(m.entries()).forEach(([key, val]) => {
            if ((val.fromUid || val.fromId || val.senderId) === fid) {
              m.delete(key);
            }
          });
        });
        emit();
      }
    } else if (ev.type === 'FRIEND_REQUEST_RESOLVED' && ev.requestId) {
      clearSuppressedId(ev.requestId);
      emit();
    }
  });

  const handleMsg = (e: MessageEvent) => {
    const req = e.data?.request;
    const targetId = req?.toUid || req?.toId || req?.receiverId;
    if (e.data?.type === 'NEW_FRIEND_REQUEST' && targetId === userId && req?.status === 'pending') {
      const sId = req?.fromUid || req?.fromId || req?.senderId;
      if (sId) resolvedAtBySender.delete(sId);
      resolvedAtById.delete(req.id);
      persistResolvedCache();
      socketMap.set(req.id, req);
      emit();
    } else if (e.data?.type === 'FRIEND_REQUEST_RESOLVED') {
      const reqId = e.data.requestId;
      const resolvedSenderId = e.data.senderId;
      const resolvedAt = typeof e.data.resolvedAt === 'number' ? e.data.resolvedAt : getServerNowMs();
      const recordedLocalNow = Date.now();
      if (reqId) {
        resolvedAtById.set(reqId, resolvedAt);
        resolvedRecordedAt.set(reqId, recordedLocalNow);
        clearSuppressedId(reqId);
      }
      if (resolvedSenderId) {
        resolvedAtBySender.set(resolvedSenderId, resolvedAt);
        resolvedRecordedAt.set(resolvedSenderId, recordedLocalNow);
        [toUidMap, subColMap, toIdMap, receiverIdMap, rtdbReqMap, apiReqMap, socketMap, localSeedMap].forEach((m) => {
          Array.from(m.entries()).forEach(([key, val]) => {
            if (val.fromUid === resolvedSenderId || val.fromId === resolvedSenderId || val.senderId === resolvedSenderId) {
              resolvedAtById.set(key, resolvedAt);
              resolvedRecordedAt.set(key, recordedLocalNow);
              m.delete(key);
            }
          });
        });
      }
      persistResolvedCache();
      emit();
    } else if (e.data?.type === 'FRIEND_REMOVED' && (e.data?.userId === userId || e.data?.friendId === userId)) {
      const fid = String(e.data?.userId === userId ? e.data.friendId : e.data.userId || '');
      if (fid) {
        localFriendsSet.delete(fid);
        firestoreLegacyFriendsSet.delete(fid);
        firestoreCanonicalFriendsSet.delete(fid);
        rtdbCanonicalFriendsSet.delete(fid);
        rtdbLegacyFriendsSet.delete(fid);
        resolvedAtBySender.delete(fid);
        resolvedAtById.delete(`freq_${fid}_${userId}`);
        persistResolvedCache();
        emit();
      }
    } else if (e.data?.type === 'FRIENDS_LIST_UPDATED' && e.data?.userId === userId) {
      syncLocalFriendsSet();
      emit();
    }
  };
  const handleLocalSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (detail) {
      handleMsg({ data: detail } as MessageEvent);
    }
  };
  liveChatBus?.addEventListener('message', handleMsg);
  if (typeof window !== 'undefined') {
    window.addEventListener('shat_masr_sync_event', handleLocalSync);
  }

  return () => {
    if (unsubSubCol) unsubSubCol();
    if (unsubToId) unsubToId();
    if (unsubFriendsCheck) unsubFriendsCheck();
    if (unsubCanonicalFriendsCheck) unsubCanonicalFriendsCheck();
    if (unsubRtdbCanonicalReqs) unsubRtdbCanonicalReqs();
    if (unsubRtdbRootReqs) unsubRtdbRootReqs();
    if (unsubRtdbCanonicalFriends) unsubRtdbCanonicalFriends();
    if (unsubRtdbLegacyFriends) unsubRtdbLegacyFriends();
    unsubSocket();
    unsubReconnect();
    unsubFriendEvents();
    liveChatBus?.removeEventListener('message', handleMsg);
    if (typeof window !== 'undefined') {
      window.removeEventListener('shat_masr_sync_event', handleLocalSync);
    }
  };
}

export function subscribeToOutgoingFriendRequests(
  userId: string,
  onOutgoingTargets: (targetIds: Set<string>) => void
): () => void {
  if (!userId || (!db && !rtdb)) {
    onOutgoingTargets(new Set());
    return () => {};
  }

  const fromUidDocs = new Map<string, string>();
  const fromIdDocs = new Map<string, string>();
  const senderIdDocs = new Map<string, string>();
  const rtdbOutgoingDocs = new Map<string, string>();

  const emit = () => {
    const next = new Set<string>();
    fromUidDocs.forEach((targetId) => {
      if (targetId && targetId !== userId) next.add(targetId);
    });
    fromIdDocs.forEach((targetId) => {
      if (targetId && targetId !== userId) next.add(targetId);
    });
    senderIdDocs.forEach((targetId) => {
      if (targetId && targetId !== userId) next.add(targetId);
    });
    rtdbOutgoingDocs.forEach((targetId) => {
      if (targetId && targetId !== userId) next.add(targetId);
    });
    onOutgoingTargets(next);
  };

  const handleSnap = (snap: any, targetMap: Map<string, string>) => {
    targetMap.clear();
    snap.docs.forEach((docSnap: QueryDocumentSnapshot<DocumentData>) => {
      const data = docSnap.data() || {};
      if (data.status === 'pending') {
        const toId = String(data.toUid || data.toId || data.receiverId || '');
        if (toId && toId !== userId) {
          targetMap.set(docSnap.id, toId);
        }
      }
    });
    emit();
  };

  let unsubFromId: (() => void) | null = null;
  let unsubRtdbOutgoing: (() => void) | null = null;

  if (db && !isFirestoreQuotaExceeded) {
    try {
      unsubFromId = onSnapshot(
        query(collection(db, 'friendRequests'), where('fromId', '==', userId), limit(30)),
        (snap) => handleSnap(snap, fromIdDocs),
        (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests/outgoing')
      );
    } catch {}
  }

  const rtdbFlatOutgoingDocs = new Map<string, string>();
  const origEmit = emit;
  const emitWithFlat = () => {
    const next = new Set<string>();
    [fromUidDocs, fromIdDocs, senderIdDocs, rtdbOutgoingDocs, rtdbFlatOutgoingDocs].forEach((m) => {
      m.forEach((targetId) => {
        if (targetId && targetId !== userId) next.add(targetId);
      });
    });
    onOutgoingTargets(next);
  };
  void origEmit;

  let unsubRtdbRootOutgoing: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdbOutgoing = onValue(
        ref(rtdb, `users/${userId}/outgoing_friend_requests`),
        (snap) => {
          rtdbOutgoingDocs.clear();
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([targetId, raw]: [string, any]) => {
              if (raw && typeof raw === 'object' && raw.status === 'pending') {
                const resolvedTo = String(raw.toId || raw.toUid || raw.toUserId || raw.receiverId || targetId || '');
                if (resolvedTo && resolvedTo !== userId) {
                  rtdbOutgoingDocs.set(String(raw.id || `freq_${userId}_${resolvedTo}`), resolvedTo);
                }
              }
            });
          }
          emitWithFlat();
        },
        () => {}
      );
    } catch {}
    try {
      unsubRtdbRootOutgoing = onValue(
        ref(rtdb, 'friendRequests'),
        (snap) => {
          rtdbFlatOutgoingDocs.clear();
          const val = snap.val();
          if (val && typeof val === 'object') {
            const inspectReq = (key: string, raw: any) => {
              if (!raw || typeof raw !== 'object') return;
              const fromId = String(raw.fromId || raw.fromUid || raw.fromUserId || raw.senderId || '');
              const toId = String(raw.toId || raw.toUid || raw.toUserId || raw.receiverId || '');
              if (fromId === userId && toId && toId !== userId && raw.status === 'pending') {
                rtdbFlatOutgoingDocs.set(String(raw.id || key), toId);
              }
            };
            Object.entries(val).forEach(([key, entry]: [string, any]) => {
              if (!entry || typeof entry !== 'object') return;
              if (entry.fromId || entry.fromUid || entry.fromUserId || entry.senderId) {
                inspectReq(key, entry);
              } else {
                Object.entries(entry).forEach(([subKey, subRaw]: [string, any]) => {
                  inspectReq(subKey, subRaw);
                });
              }
            });
          }
          emitWithFlat();
        },
        () => {}
      );
    } catch {}
  }

  const unsubFriendEvents = realtimeSocket.subscribeToFriendEvents((ev) => {
    if (ev.type === 'FRIEND_REQUEST_RESOLVED' && ev.requestId) {
      fromUidDocs.delete(ev.requestId);
      fromIdDocs.delete(ev.requestId);
      senderIdDocs.delete(ev.requestId);
      rtdbOutgoingDocs.delete(ev.requestId);
      rtdbFlatOutgoingDocs.delete(ev.requestId);
      emitWithFlat();
    } else if ((ev.type === 'FRIEND_ACCEPTED' || ev.type === 'FRIEND_REMOVED') && (ev.userId === userId || ev.friendId === userId)) {
      const targetFid = ev.userId === userId ? ev.friendId : ev.userId;
      if (targetFid) {
        [fromUidDocs, fromIdDocs, senderIdDocs, rtdbOutgoingDocs, rtdbFlatOutgoingDocs].forEach((m) => {
          Array.from(m.entries()).forEach(([k, v]) => {
            if (v === targetFid) m.delete(k);
          });
        });
        emitWithFlat();
      }
    }
  });

  const handleMsg = (e: MessageEvent) => {
    if (e.data?.type === 'FRIEND_REQUEST_RESOLVED' && e.data?.requestId) {
      const reqId = String(e.data.requestId);
      fromUidDocs.delete(reqId);
      fromIdDocs.delete(reqId);
      senderIdDocs.delete(reqId);
      rtdbOutgoingDocs.delete(reqId);
      rtdbFlatOutgoingDocs.delete(reqId);
      emitWithFlat();
    }
  };
  const handleLocalSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (detail) handleMsg({ data: detail } as MessageEvent);
  };
  liveChatBus?.addEventListener('message', handleMsg);
  if (typeof window !== 'undefined') {
    window.addEventListener('shat_masr_sync_event', handleLocalSync);
  }

  return () => {
    if (unsubFromId) unsubFromId();
    if (unsubRtdbOutgoing) unsubRtdbOutgoing();
    if (unsubRtdbRootOutgoing) unsubRtdbRootOutgoing();
    unsubFriendEvents();
    liveChatBus?.removeEventListener('message', handleMsg);
    if (typeof window !== 'undefined') {
      window.removeEventListener('shat_masr_sync_event', handleLocalSync);
    }
  };
}

export interface FriendRequestOutcomeEvent {
  requestId: string;
  targetId: string;
  targetName: string;
  targetAvatar?: string;
  timestamp: number;
}

export function subscribeToRtdbFriendRequestOutcomes(
  userId: string,
  callbacks: {
    onAccepted: (ev: FriendRequestOutcomeEvent) => void;
    onRejected: (ev: FriendRequestOutcomeEvent) => void;
  }
): () => void {
  if (!userId || !rtdb) return () => {};
  let disposed = false;
  const sessionOpenedAt = getServerNowMs();
  const baselineIds = new Set<string>();
  const notifiedOutcomes = new Set<string>();
  let outgoingBaselineDone = false;
  let rootBaselineDone = false;
  const perTargetUnsubs = new Map<string, () => void>();
  const targetBaselineDone = new Set<string>();

  const processEntry = (
    reqId: string,
    raw: any,
    isInitialSnap: boolean
  ) => {
    if (disposed || !raw || typeof raw !== 'object') return;
    const fromId = String(raw.fromId || raw.fromUid || raw.fromUserId || raw.senderId || userId);
    const toId = String(raw.toId || raw.toUid || raw.toUserId || raw.receiverId || '');
    if (fromId !== userId || !toId || toId === userId) return;

    const status = String(raw.status || '').toLowerCase();
    const resolvedTs =
      resolveTimestampMs(raw.acceptedAt ?? raw.rejectedAt ?? raw.respondedAt ?? raw.updatedAt) ?? 0;

    if (status === 'accepted' || status === 'rejected') {
      const outcomeKey = `${reqId}:${status}:${resolvedTs}`;
      if (isInitialSnap && (resolvedTs === 0 || resolvedTs < sessionOpenedAt - 3000)) {
        baselineIds.add(outcomeKey);
        return;
      }
      if (baselineIds.has(outcomeKey) || notifiedOutcomes.has(outcomeKey)) return;
      notifiedOutcomes.add(outcomeKey);
      const payload: FriendRequestOutcomeEvent = {
        requestId: reqId,
        targetId: toId,
        targetName: String(raw.responderName || raw.toName || 'عضو شات مصر'),
        targetAvatar: raw.responderAvatar || '',
        timestamp: resolvedTs || Date.now(),
      };
      if (status === 'accepted') {
        callbacks.onAccepted(payload);
      } else {
        callbacks.onRejected(payload);
      }
    }
  };

  const ensureTargetWatcher = (targetId: string) => {
    if (!rtdb || disposed || !targetId || targetId === userId || perTargetUnsubs.has(targetId)) return;
    try {
      const unsub = onValue(
        ref(rtdb, `friendRequests/${targetId}`),
        (snap) => {
          const isInitial = !targetBaselineDone.has(targetId);
          targetBaselineDone.add(targetId);
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([reqId, raw]: [string, any]) => {
              processEntry(String(raw?.id || reqId), raw, isInitial);
            });
          }
        },
        () => {}
      );
      perTargetUnsubs.set(targetId, unsub);
    } catch {}
  };

  let unsubOutgoing: (() => void) | null = null;
  try {
    unsubOutgoing = onValue(
      ref(rtdb, `users/${userId}/outgoing_friend_requests`),
      (snap) => {
        const isInitial = !outgoingBaselineDone;
        outgoingBaselineDone = true;
        const val = snap.val();
        if (val && typeof val === 'object') {
          Object.entries(val).forEach(([targetId, raw]: [string, any]) => {
            if (!raw || typeof raw !== 'object') return;
            const resolvedTo = String(raw.toId || raw.receiverId || targetId || '');
            if (resolvedTo && resolvedTo !== userId) {
              ensureTargetWatcher(resolvedTo);
              processEntry(String(raw.id || `freq_${userId}_${resolvedTo}`), { ...raw, fromId: userId, toId: resolvedTo }, isInitial);
            }
          });
        }
      },
      () => {}
    );
  } catch {}

  let unsubRoot: (() => void) | null = null;
  try {
    unsubRoot = onValue(
      ref(rtdb, 'friendRequests'),
      (snap) => {
        const isInitial = !rootBaselineDone;
        rootBaselineDone = true;
        const val = snap.val();
        if (val && typeof val === 'object') {
          Object.entries(val).forEach(([key, entry]: [string, any]) => {
            if (!entry || typeof entry !== 'object') return;
            if (entry.fromId || entry.fromUid || entry.fromUserId || entry.senderId) {
              processEntry(String(entry.id || key), entry, isInitial);
            } else {
              Object.entries(entry).forEach(([subKey, subRaw]: [string, any]) => {
                processEntry(String(subRaw?.id || subKey), subRaw, isInitial);
              });
            }
          });
        }
      },
      () => {}
    );
  } catch {}

  return () => {
    disposed = true;
    if (unsubOutgoing) unsubOutgoing();
    if (unsubRoot) unsubRoot();
    perTargetUnsubs.forEach((unsub) => unsub());
    perTargetUnsubs.clear();
  };
}

// ==========================================
// FRIENDS MANAGEMENT (Firestore + RTDB Dual Sync)
// ==========================================

export async function acceptFriendRequestInDB(
  currentUserId: string,
  friendData: {
    id: string;
    name: string;
    avatar?: string;
    countryFlag?: string;
    role?: string;
    vipBadge?: string;
    bio?: string;
  },
  currentUserData?: Partial<User>,
  requestId?: string
): Promise<void> {
  const friendId = String(friendData?.id || '').trim();
  if (
    !currentUserId ||
    !friendId ||
    currentUserId === friendId ||
    currentUserId.includes('/') ||
    friendId.includes('/')
  ) {
    throw new Error('Invalid friend request participant ID');
  }

  const now = getServerNowMs();

  const currentFriendRecord: Friend = {
    id: friendId,
    friendId,
    name: friendData.name || 'عضو شات مصر',
    avatar: friendData.avatar || '',
    countryFlag: friendData.countryFlag || '🇪🇬',
    role: friendData.role || 'عضو مميز',
    vipBadge: friendData.vipBadge || '',
    bio: friendData.bio || '',
    addedAt: now
  };

  const peerFriendRecord: Friend = {
    id: currentUserId,
    friendId: currentUserId,
    name: currentUserData?.name || 'عضو شات مصر',
    avatar: currentUserData?.avatar || '',
    countryFlag: currentUserData?.countryFlag || '🇪🇬',
    role: currentUserData?.role || 'عضو مميز',
    vipBadge: currentUserData?.vipBadge || '',
    bio: currentUserData?.bio || '',
    addedAt: now
  };

  const isTransientAcceptErr = (err: any): boolean => {
    const code = String(err?.code || '').toLowerCase();
    const msg = String(err?.message || '').toLowerCase();
    return (
      code.includes('unavailable') ||
      code.includes('deadline-exceeded') ||
      code.includes('aborted') ||
      code.includes('resource-exhausted') ||
      msg.includes('offline') ||
      msg.includes('reach cloud firestore') ||
      msg.includes('network') ||
      msg.includes('failed to fetch') ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    );
  };

  const sanitizeReqId = (id?: string | null): string | null => {
    const clean = typeof id === 'string' ? id.trim() : '';
    if (!clean || clean.includes('/')) return null;
    return clean;
  };

  const candidateReqIds = new Set<string>([`freq_${friendId}_${currentUserId}`]);
  const cleanPassedReqId = sanitizeReqId(requestId);
  if (cleanPassedReqId) candidateReqIds.add(cleanPassedReqId);
  const trackedIds = activePendingReqIdsByPair.get(`${friendId}_${currentUserId}`);
  if (trackedIds) {
    trackedIds.forEach((id) => {
      const clean = sanitizeReqId(id);
      if (clean) candidateReqIds.add(clean);
    });
  }
  const reverseReqIds = new Set<string>([`freq_${currentUserId}_${friendId}`]);

  const chatId = getConversationId(currentUserId, friendId);
  const acceptedPatch = {
    status: 'accepted',
    acceptedAt: now,
    respondedAt: now,
    respondedAtMs: now,
    chatId,
  };

  // 1. Instant RTDB persistence FIRST: update friends, friendRequests status -> 'accepted', and mark friend_request notifications read
  const effectiveReqId = requestId || `freq_${friendId}_${currentUserId}`;
  let rtdbCommitted = false;
  if (rtdb) {
    try {
      const rtdbUpdates: Promise<unknown>[] = [
        set(ref(rtdb, `friends/${currentUserId}/${friendId}`), { ...currentFriendRecord, chatId }),
        set(ref(rtdb, `friends/${friendId}/${currentUserId}`), { ...peerFriendRecord, chatId }),
        set(ref(rtdb, `users/${currentUserId}/friends/${friendId}`), { ...currentFriendRecord, chatId }),
        set(ref(rtdb, `users/${friendId}/friends/${currentUserId}`), { ...peerFriendRecord, chatId }),
        update(ref(rtdb, `users/${friendId}/outgoing_friend_requests/${currentUserId}`), {
          id: effectiveReqId,
          fromId: friendId,
          fromUserId: friendId,
          toId: currentUserId,
          toUserId: currentUserId,
          receiverId: currentUserId,
          fromName: currentFriendRecord.name,
          toName: peerFriendRecord.name,
          responderName: peerFriendRecord.name,
          responderAvatar: peerFriendRecord.avatar || '',
          status: 'accepted',
          acceptedAt: now,
          respondedAt: now,
        }),
        set(ref(rtdb, `users/${currentUserId}/outgoing_friend_requests/${friendId}`), null),
        update(ref(rtdb, `user_direct_chats/${currentUserId}/${chatId}`), {
          chatId,
          peerId: friendId,
          peerName: currentFriendRecord.name,
          peerAvatar: currentFriendRecord.avatar || '',
        }),
        update(ref(rtdb, `user_direct_chats/${friendId}/${chatId}`), {
          chatId,
          peerId: currentUserId,
          peerName: peerFriendRecord.name,
          peerAvatar: peerFriendRecord.avatar || '',
        }),
      ];
      candidateReqIds.forEach((id) => {
        const acceptRtdbPayload = {
          id,
          fromId: friendId,
          fromUid: friendId,
          fromUserId: friendId,
          senderId: friendId,
          toId: currentUserId,
          toUid: currentUserId,
          toUserId: currentUserId,
          receiverId: currentUserId,
          toName: peerFriendRecord.name,
          responderName: peerFriendRecord.name,
          responderAvatar: peerFriendRecord.avatar || '',
          ...acceptedPatch,
        };
        rtdbUpdates.push(
          update(ref(rtdb!, `friendRequests/${currentUserId}/${id}`), acceptRtdbPayload),
          update(ref(rtdb!, `friendRequests/${id}`), acceptRtdbPayload).catch(() => {})
        );
      });
      await Promise.allSettled(rtdbUpdates);
      rtdbCommitted = true;
      markUserNotificationsRead(
        currentUserId,
        Array.from(new Set([...candidateReqIds, `freq_${friendId}_${currentUserId}`]))
      ).catch(() => {});
    } catch {}
  }

  // 2. Best-effort Firestore mirror (skipped if quota-exceeded; never blocks RTDB accept)
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const lookupPromise = Promise.allSettled([
        getDocs(query(collection(db, 'friendRequests'), where('toId', '==', currentUserId), where('fromId', '==', friendId))),
        getDocs(query(collection(db, 'friendRequests'), where('toUid', '==', currentUserId), where('fromUid', '==', friendId))),
        getDocs(query(collection(db, 'friendRequests'), where('receiverId', '==', currentUserId), where('senderId', '==', friendId))),
        getDocs(query(collection(db, 'friendRequests'), where('toId', '==', friendId), where('fromId', '==', currentUserId))),
        getDocs(query(collection(db, 'friendRequests'), where('toUid', '==', friendId), where('fromUid', '==', currentUserId))),
        getDocs(query(collection(db, 'friendRequests'), where('receiverId', '==', friendId), where('senderId', '==', currentUserId))),
      ]);
      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1400));
      const lookupResults = await Promise.race([lookupPromise, timeoutPromise]);
      if (Array.isArray(lookupResults)) {
        const [byTo, byToUid, byReceiver, revByTo, revByToUid, revByReceiver] = lookupResults;
        if (byTo.status === 'fulfilled') byTo.value.docs.forEach((d) => candidateReqIds.add(d.id));
        if (byToUid.status === 'fulfilled') byToUid.value.docs.forEach((d) => candidateReqIds.add(d.id));
        if (byReceiver.status === 'fulfilled') byReceiver.value.docs.forEach((d) => candidateReqIds.add(d.id));
        if (revByTo.status === 'fulfilled') revByTo.value.docs.forEach((d) => reverseReqIds.add(d.id));
        if (revByToUid.status === 'fulfilled') revByToUid.value.docs.forEach((d) => reverseReqIds.add(d.id));
        if (revByReceiver.status === 'fulfilled') revByReceiver.value.docs.forEach((d) => reverseReqIds.add(d.id));
      }
    } catch {}

    const myFriendRef = doc(db, 'users', currentUserId, 'friends', friendId);
    const peerFriendRef = doc(db, 'users', friendId, 'friends', currentUserId);
    const myCanonicalFriendRef = doc(db, 'friends', currentUserId, 'items', friendId);
    const peerCanonicalFriendRef = doc(db, 'friends', friendId, 'items', currentUserId);
    const myFriendPayload = { ...currentFriendRecord, chatId, timestamp: serverTimestamp() };
    const peerFriendPayload = { ...peerFriendRecord, chatId, timestamp: serverTimestamp() };

    let firestoreCommitted = false;
    let fatalError: any = null;

    try {
      const batch = writeBatch(db);
      batch.set(myFriendRef, myFriendPayload, { merge: true });
      batch.set(peerFriendRef, peerFriendPayload, { merge: true });
      batch.set(myCanonicalFriendRef, myFriendPayload, { merge: true });
      batch.set(peerCanonicalFriendRef, peerFriendPayload, { merge: true });
      batch.set(
        doc(db, 'users', currentUserId),
        { friends: arrayUnion(friendId), updatedAt: serverTimestamp() },
        { merge: true }
      );
      batch.set(
        doc(db, 'users', friendId),
        { friends: arrayUnion(currentUserId), updatedAt: serverTimestamp() },
        { merge: true }
      );

      candidateReqIds.forEach((id) => {
        batch.set(
          doc(db!, 'friendRequests', id),
          {
            id,
            fromId: friendId,
            fromUid: friendId,
            fromUserId: friendId,
            senderId: friendId,
            toId: currentUserId,
            toUid: currentUserId,
            toUserId: currentUserId,
            receiverId: currentUserId,
            ...acceptedPatch,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        batch.set(
          doc(db!, 'friendRequests', currentUserId, 'requests', id),
          {
            id,
            fromId: friendId,
            fromUid: friendId,
            fromUserId: friendId,
            senderId: friendId,
            toId: currentUserId,
            toUid: currentUserId,
            toUserId: currentUserId,
            receiverId: currentUserId,
            ...acceptedPatch,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      });

      await batch.commit();
      firestoreCommitted = true;
    } catch (batchErr) {
      await recoverFirebaseNetwork().catch(() => {});
      const reqAcceptPromises: Promise<void>[] = [];
      candidateReqIds.forEach((id) => {
        reqAcceptPromises.push(
          setDoc(
            doc(db!, 'friendRequests', id),
            {
              id,
              fromId: friendId,
              fromUid: friendId,
              fromUserId: friendId,
              senderId: friendId,
              toId: currentUserId,
              toUid: currentUserId,
              toUserId: currentUserId,
              receiverId: currentUserId,
              ...acceptedPatch,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          )
        );
        reqAcceptPromises.push(
          setDoc(
            doc(db!, 'friendRequests', currentUserId, 'requests', id),
            {
              id,
              fromId: friendId,
              fromUid: friendId,
              fromUserId: friendId,
              senderId: friendId,
              toId: currentUserId,
              toUid: currentUserId,
              toUserId: currentUserId,
              receiverId: currentUserId,
              ...acceptedPatch,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          )
        );
      });

      const [myRes, peerRes] = await Promise.allSettled([
        setDoc(myFriendRef, myFriendPayload, { merge: true }),
        setDoc(peerFriendRef, peerFriendPayload, { merge: true }),
        setDoc(myCanonicalFriendRef, myFriendPayload, { merge: true }),
        setDoc(peerCanonicalFriendRef, peerFriendPayload, { merge: true }),
        setDoc(
          doc(db!, 'users', currentUserId),
          { friends: arrayUnion(friendId), updatedAt: serverTimestamp() },
          { merge: true }
        ),
        setDoc(
          doc(db!, 'users', friendId),
          { friends: arrayUnion(currentUserId), updatedAt: serverTimestamp() },
          { merge: true }
        ),
        ...reqAcceptPromises
      ]);

      if (myRes.status === 'fulfilled' || peerRes.status === 'fulfilled') {
        firestoreCommitted = true;
      } else if (isTransientAcceptErr(batchErr) || isTransientAcceptErr(myRes.reason) || isTransientAcceptErr(peerRes.reason)) {
        firestoreCommitted = true;
        handleFirestoreError(batchErr, OperationType.WRITE, `friendRequests/accept/${friendId}`);
      } else {
        fatalError = myRes.reason || peerRes.reason || batchErr;
      }
    }

    if (!firestoreCommitted && !rtdbCommitted && fatalError) {
      handleFirestoreError(fatalError, OperationType.WRITE, `friendRequests/accept/${friendId}`);
      throw fatalError;
    }

    try {
      const notifSnap = await getDocs(
        query(collection(db, 'users', currentUserId, 'notifications'), where('kind', '==', 'friend_request'))
      );
      const markReads: Promise<unknown>[] = [];
      notifSnap.docs.forEach((d) => {
        const nd = d.data() || {};
        if (!nd.isRead && (nd.actorId === friendId || nd.refId === requestId || nd.refId === `freq_${friendId}_${currentUserId}`)) {
          markReads.push(setDoc(d.ref, { isRead: true }, { merge: true }));
        }
      });
      if (markReads.length > 0) Promise.allSettled(markReads).catch(() => {});
    } catch {}
  }

  clearSeenFriendRequestAlert(currentUserId, effectiveReqId);
  activePendingReqIdsByPair.delete(`${friendId}_${currentUserId}`);

  fetchWithFirebaseAuth('/api/friend-requests/respond', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestId: effectiveReqId,
      status: 'accepted',
      userId: currentUserId,
      friendId,
      chatId,
      friendData: currentFriendRecord,
      currentUserData: peerFriendRecord,
    }),
  }).catch(() => {});

  realtimeSocket.sendAcceptFriend(
    effectiveReqId,
    currentUserId,
    friendId,
    currentFriendRecord,
    peerFriendRecord
  );

  // Notify sender immediately in real time that their friend request was accepted
  sendUserRealtimeNotification({
    targetUserId: friendId,
    actorId: currentUserId,
    actorName: currentUserData?.name || 'عضو شات مصر',
    actorAvatar: currentUserData?.avatar || '',
    kind: 'friend_accept',
    message: `قبل ${currentUserData?.name || 'عضو شات مصر'} طلب صداقتك! أصبحتما أصدقاء الآن 🎉`,
    refId: currentUserId,
    dedupeKey: `friend_accept_${currentUserId}_${friendId}`,
  }).catch(() => {});

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('shatmasr:friend_accepted_local', {
        detail: {
          friendId,
          chatId,
          friendName: friendData.name || 'عضو شات مصر',
          friendAvatar: friendData.avatar || '',
        },
      })
    );
  }

  // Commit local cache updates cleanly
  try {
    const localKey = `user_friends_${currentUserId}`;
    const raw = localStorage.getItem(localKey);
    const list: Friend[] = raw ? JSON.parse(raw) : [];
    const updated = list.filter(f => (f.friendId || f.id) !== friendId);
    updated.unshift(currentFriendRecord);
    localStorage.setItem(localKey, JSON.stringify(updated));

    const reqKey = `friendRequests_${currentUserId}`;
    const reqRaw = localStorage.getItem(reqKey);
    if (reqRaw) {
      const reqList: FriendRequest[] = JSON.parse(reqRaw);
      const filteredReqs = reqList.filter(
        r => r.senderId !== friendId && r.fromId !== friendId && r.fromUid !== friendId && r.id !== requestId
      );
      localStorage.setItem(reqKey, JSON.stringify(filteredReqs));
    }

    const resKey = `resolved_friend_reqs_${currentUserId}`;
    const resRaw = localStorage.getItem(resKey);
    const resParsed = resRaw ? JSON.parse(resRaw) : {};
    const idsMap: Record<string, number> =
      resParsed?.idsMap && typeof resParsed.idsMap === 'object' ? { ...resParsed.idsMap } : {};
    const sendersMap: Record<string, number> =
      resParsed?.sendersMap && typeof resParsed.sendersMap === 'object' ? { ...resParsed.sendersMap } : {};
    if (requestId) idsMap[requestId] = now;
    idsMap[`freq_${friendId}_${currentUserId}`] = now;
    if (friendId) sendersMap[friendId] = now;
    localStorage.setItem(
      resKey,
      JSON.stringify({
        idsMap: Object.fromEntries(Object.entries(idsMap).slice(-250)),
        sendersMap: Object.fromEntries(Object.entries(sendersMap).slice(-250)),
      })
    );
  } catch {}

  const friendsUpdatedPayload = {
    type: 'FRIENDS_LIST_UPDATED',
    userId: currentUserId,
    friend: currentFriendRecord
  };
  const resolvedPayload = {
    type: 'FRIEND_REQUEST_RESOLVED',
    requestId: effectiveReqId,
    senderId: friendId,
    resolvedAt: now
  };
  liveChatBus?.postMessage(friendsUpdatedPayload);
  liveChatBus?.postMessage(resolvedPayload);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: friendsUpdatedPayload }));
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: resolvedPayload }));
  }
}

export async function declineFriendRequestInDB(
  currentUserId: string,
  requestId: string,
  senderId?: string
): Promise<void> {
  const now = getServerNowMs();
  try {
    const key = `friendRequests_${currentUserId}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      const list: FriendRequest[] = JSON.parse(raw);
      const filtered = list.filter(
        r => r.id !== requestId && r.senderId !== senderId && r.fromId !== senderId && r.fromUid !== senderId
      );
      localStorage.setItem(key, JSON.stringify(filtered));
    }

    const resKey = `resolved_friend_reqs_${currentUserId}`;
    const resRaw = localStorage.getItem(resKey);
    const resParsed = resRaw ? JSON.parse(resRaw) : {};
    const idsMap: Record<string, number> =
      resParsed?.idsMap && typeof resParsed.idsMap === 'object' ? { ...resParsed.idsMap } : {};
    const sendersMap: Record<string, number> =
      resParsed?.sendersMap && typeof resParsed.sendersMap === 'object' ? { ...resParsed.sendersMap } : {};
    if (requestId) idsMap[requestId] = now;
    if (senderId) {
      idsMap[`freq_${senderId}_${currentUserId}`] = now;
      sendersMap[senderId] = now;
    }
    localStorage.setItem(
      resKey,
      JSON.stringify({
        idsMap: Object.fromEntries(Object.entries(idsMap).slice(-250)),
        sendersMap: Object.fromEntries(Object.entries(sendersMap).slice(-250)),
      })
    );
  } catch {}

  const candidateReqIds = new Set<string>();
  if (requestId) candidateReqIds.add(requestId);
  if (senderId) {
    candidateReqIds.add(`freq_${senderId}_${currentUserId}`);
    const trackedIds = activePendingReqIdsByPair.get(`${senderId}_${currentUserId}`);
    if (trackedIds) trackedIds.forEach((id) => candidateReqIds.add(id));
  }

  let resolvedSenderId = senderId || '';
  if (!resolvedSenderId && requestId) {
    const match = requestId.match(/^freq_(.+)_([^_]+)$/);
    if (match?.[1]) resolvedSenderId = match[1];
  }
  if (resolvedSenderId) {
    try {
      localStorage.setItem(`shat_masr_freq_cooldown_${resolvedSenderId}_${currentUserId}`, String(now));
    } catch {}
  }

  let rtdbCommitted = false;
  if (rtdb) {
    let responderName = 'عضو شات مصر';
    try {
      const myProfileRaw = localStorage.getItem('arab_chat_user');
      if (myProfileRaw) {
        const parsed = JSON.parse(myProfileRaw);
        if (parsed?.name) responderName = String(parsed.name);
      }
    } catch {}
    const rtdbRejectTasks: Promise<unknown>[] = [];
    candidateReqIds.forEach((id) => {
      const rejectPayload: Record<string, any> = {
        id,
        toId: currentUserId,
        toUid: currentUserId,
        toUserId: currentUserId,
        receiverId: currentUserId,
        toName: responderName,
        responderName,
        status: 'rejected',
        rejectedAt: now,
        respondedAt: now,
      };
      if (resolvedSenderId) {
        rejectPayload.fromId = resolvedSenderId;
        rejectPayload.fromUid = resolvedSenderId;
        rejectPayload.fromUserId = resolvedSenderId;
        rejectPayload.senderId = resolvedSenderId;
      }
      rtdbRejectTasks.push(
        update(ref(rtdb!, `friendRequests/${currentUserId}/${id}`), rejectPayload).catch(() => {}),
        update(ref(rtdb!, `friendRequests/${id}`), rejectPayload).catch(() => {})
      );
    });
    if (resolvedSenderId) {
      rtdbRejectTasks.push(
        update(ref(rtdb, `users/${resolvedSenderId}/outgoing_friend_requests/${currentUserId}`), {
          id: requestId || `freq_${resolvedSenderId}_${currentUserId}`,
          fromId: resolvedSenderId,
          fromUserId: resolvedSenderId,
          toId: currentUserId,
          toUserId: currentUserId,
          receiverId: currentUserId,
          toName: responderName,
          responderName,
          status: 'rejected',
          rejectedAt: now,
          respondedAt: now,
        }).catch(() => {})
      );
    }
    try {
      await Promise.allSettled(rtdbRejectTasks);
      rtdbCommitted = true;
      markUserNotificationsRead(
        currentUserId,
        Array.from(new Set([...candidateReqIds, ...(resolvedSenderId ? [`freq_${resolvedSenderId}_${currentUserId}`] : [])]))
      ).catch(() => {});
    } catch {}
  }

  if (db && !isFirestoreQuotaExceeded) {
    try {
      if (senderId) {
        try {
          const [byTo, byToUid, byReceiver] = await Promise.all([
            getDocs(query(collection(db, 'friendRequests'), where('toId', '==', currentUserId), where('fromId', '==', senderId))),
            getDocs(query(collection(db, 'friendRequests'), where('toUid', '==', currentUserId), where('fromUid', '==', senderId))),
            getDocs(query(collection(db, 'friendRequests'), where('receiverId', '==', currentUserId), where('senderId', '==', senderId))),
          ]);
          byTo.docs.forEach((d) => candidateReqIds.add(d.id));
          byToUid.docs.forEach((d) => candidateReqIds.add(d.id));
          byReceiver.docs.forEach((d) => candidateReqIds.add(d.id));
        } catch {}
      }

      const batch = writeBatch(db);
      candidateReqIds.forEach((id) => {
        batch.delete(doc(db!, 'friendRequests', id));
        batch.delete(doc(db!, 'friendRequests', currentUserId, 'requests', id));
      });
      await batch.commit();
      if (senderId) {
        activePendingReqIdsByPair.delete(`${senderId}_${currentUserId}`);
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `friendRequests/decline/${requestId}`);
      if (!rtdbCommitted) throw e;
    }
  } else if (senderId) {
    activePendingReqIdsByPair.delete(`${senderId}_${currentUserId}`);
  }

  if (resolvedSenderId) {
    realtimeSocket.sendDeclineFriend(
      requestId || `freq_${resolvedSenderId}_${currentUserId}`,
      currentUserId,
      resolvedSenderId
    );
  }

  clearSeenFriendRequestAlert(
    currentUserId,
    requestId || (resolvedSenderId ? `freq_${resolvedSenderId}_${currentUserId}` : '')
  );

  if (requestId || resolvedSenderId) {
    const resolvedPayload = {
      type: 'FRIEND_REQUEST_RESOLVED',
      requestId: requestId || (resolvedSenderId ? `freq_${resolvedSenderId}_${currentUserId}` : undefined),
      senderId: resolvedSenderId || senderId,
      resolvedAt: now
    };
    liveChatBus?.postMessage(resolvedPayload);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: resolvedPayload }));
    }
  }
}

// ==========================================
// 6.5. COIN TRANSFERS & NOTIFICATION PREFERENCES
// ==========================================

export async function transferCoinsInDB(
  senderId: string,
  recipientId: string,
  amount: number,
  senderName: string,
  recipientName: string
): Promise<{ success: boolean; newSenderBalance?: number; error?: string }> {
  if (amount <= 0 || !Number.isFinite(amount)) {
    return { success: false, error: 'يرجى إدخال مبلغ كوينز صحيح أكبر من الصفر.' };
  }
  if (senderId === recipientId) {
    return { success: false, error: 'لا يمكن تحويل الكوينز إلى نفس الحساب.' };
  }

  // Check sender balance from localStorage ('arab_chat_user' first, fallback 'arab_egypt_chat_user')
  let senderBalance = 0;
  try {
    const rawPrimary = localStorage.getItem('arab_chat_user');
    const rawFallback = localStorage.getItem('arab_egypt_chat_user');
    const parsedPrimary = rawPrimary ? JSON.parse(rawPrimary) : null;
    const parsedFallback = rawFallback ? JSON.parse(rawFallback) : null;
    if (parsedPrimary && (!parsedPrimary.id || parsedPrimary.id === senderId)) {
      senderBalance = Number(parsedPrimary.coins || 0);
    } else if (parsedFallback) {
      senderBalance = Number(parsedFallback.coins || 0);
    }
  } catch {}

  if (senderBalance < amount && db) {
    try {
      const snap = await getDoc(doc(db, 'users', senderId));
      if (snap.exists()) {
        const dbCoins = Number(snap.data()?.coins || 0);
        if (dbCoins > senderBalance) senderBalance = dbCoins;
      }
    } catch {}
  }

  if (senderBalance < amount) {
    return { 
      success: false, 
      error: `رصيدك الحالي (${senderBalance.toLocaleString()} كوينز) غير كافٍ لتحويل (${amount.toLocaleString()} كوينز).` 
    };
  }

  const newSenderBalance = senderBalance - amount;

  // 1. Update localStorage on primary key 'arab_chat_user'
  try {
    const raw = localStorage.getItem('arab_chat_user');
    if (raw) {
      const u = JSON.parse(raw);
      u.coins = newSenderBalance;
      saveCompactUserToStorage(u);
    }
    const rawLegacy = localStorage.getItem('arab_egypt_chat_user');
    if (rawLegacy) {
      const u2 = JSON.parse(rawLegacy);
      u2.coins = newSenderBalance;
      saveCompactUserToStorage(u2, 'arab_egypt_chat_user');
    }
  } catch {}

  // 2. Update Firestore (safe merge in case user doc didn't exist yet)
  if (db) {
    try {
      await setDoc(doc(db, 'users', senderId), {
        id: senderId,
        name: senderName,
        coins: newSenderBalance,
        updatedAt: serverTimestamp()
      }, { merge: true });
      await setDoc(doc(db, 'users', recipientId), {
        id: recipientId,
        name: recipientName,
        coins: increment(amount),
        updatedAt: serverTimestamp()
      }, { merge: true });
      await addDoc(collection(db, 'coin_transfers'), {
        senderId,
        senderName,
        recipientId,
        recipientName,
        amount,
        createdAt: serverTimestamp()
      });
    } catch (e) {
      console.warn('Firestore coin transfer notice:', e);
    }
  }

  // 3. Update RTDB
  if (rtdb) {
    try {
      const senderRef = ref(rtdb, `users/${senderId}/coins`);
      const recipientRef = ref(rtdb, `users/${recipientId}/coins`);
      const snapRecip = await get(recipientRef);
      const curRecipCoins = Number(snapRecip.val() || 0);
      await set(senderRef, newSenderBalance);
      await set(recipientRef, curRecipCoins + amount);

      const transferPush = push(ref(rtdb, 'coin_transfers'));
      await set(transferPush, {
        senderId,
        senderName,
        recipientId,
        recipientName,
        amount,
        createdAt: Date.now()
      });
    } catch (e) {
      console.warn('RTDB coin transfer notice:', e);
    }
  }

  // 4. Socket + Tab Broadcast
  realtimeSocket.updateProfile({ id: senderId, coins: newSenderBalance });
  liveChatBus?.postMessage({
    type: 'USER_PROFILE_SYNC',
    userId: senderId,
    user: { coins: newSenderBalance }
  });
  liveChatBus?.postMessage({
    type: 'COINS_TRANSFERRED',
    senderId,
    recipientId,
    amount,
    senderName,
    recipientName
  });

  return { success: true, newSenderBalance };
}

export async function updateNotificationPreferences(
  userId: string,
  prefs: { directMessages: boolean; gifts: boolean }
): Promise<boolean> {
  const cleanUserId = String(userId || '').trim();
  if (!cleanUserId || cleanUserId.includes('/')) {
    throw new Error('معرّف المستخدم غير صالح لحفظ تفضيلات الإشعارات');
  }

  const errors: unknown[] = [];
  let firestoreSaved = false;
  let realtimeSaved = false;

  // Firestore is the canonical profile store and is observed by the app's user-profile listener.
  if (db && !isFirestoreQuotaExceeded) {
    try {
      await setDoc(
        doc(db, 'users', cleanUserId),
        { notificationPrefs: prefs, updatedAt: serverTimestamp() },
        { merge: true }
      );
      firestoreSaved = true;
    } catch (error) {
      errors.push(error);
      console.warn('Firestore notification prefs update failed:', error);
    }
  }

  if (rtdb) {
    try {
      await set(ref(rtdb, `users/${cleanUserId}/notificationPrefs`), {
        ...prefs,
        updatedAt: Date.now()
      });
      realtimeSaved = true;
    } catch (error) {
      errors.push(error);
      console.warn('RTDB notification prefs update failed:', error);
    }
  }

  if (!firestoreSaved && !realtimeSaved) {
    throw errors[0] || new Error('تعذر الاتصال بقاعدة البيانات لحفظ تفضيلات الإشعارات');
  }

  // Local storage is only a cache; never report success before a remote write succeeds.
  try {
    localStorage.setItem(`user_notification_prefs_${cleanUserId}`, JSON.stringify(prefs));
  } catch {}
  return true;
}

// Shared multiplexer for friends list per userId so RoomsView, PrivateChatView & FriendsList share 1 listener
const sharedFriendsSubs = new Map<
  string,
  {
    listeners: Set<(friends: Friend[]) => void>;
    latest: Friend[];
    cleanup: () => void;
  }
>();

export function subscribeToFriendsList(
  currentUserId: string,
  onFriends: (friends: Friend[]) => void
): () => void {
  if (!currentUserId) {
    onFriends([]);
    return () => {};
  }

  let entry = sharedFriendsSubs.get(currentUserId);
  if (!entry) {
    const localKey = `user_friends_${currentUserId}`;
    const loadLocal = (): Friend[] => {
      try {
        const raw = localStorage.getItem(localKey);
        return raw ? JSON.parse(raw) : [];
      } catch {
        return [];
      }
    };

    let currentFriendsMap: { [id: string]: Friend } = {};
    let fsLegacyFriendsMap: { [id: string]: Friend } = {};
    let fsCanonicalFriendsMap: { [id: string]: Friend } = {};
    let rtdbLegacyFriendsMap: { [id: string]: Friend } = {};
    let rtdbCanonicalFriendsMap: { [id: string]: Friend } = {};
    let apiFriendsMap: { [id: string]: Friend } = {};
    const recentlyRemovedFriendIds = new Map<string, number>();
    let hasFsServerFriends = false;
    let lastFsFriendsSyncAt = 0;
    loadLocal().forEach((f) => {
      const id = f.friendId || f.id;
      if (id) currentFriendsMap[id] = f;
    });

    const rtdbOnlineSet = new Set<string>();
    const onlineStatusMap = new Map<string, User['status']>();
    const lastSeenMap = new Map<string, number>();

    const listeners = new Set<(friends: Friend[]) => void>();
    const sharedEntry = {
      listeners,
      latest: [] as Friend[],
      cleanup: () => {},
    };

    const isRecentlyRemoved = (id: string, addedAt?: number): boolean => {
      const removedAt = recentlyRemovedFriendIds.get(id);
      if (!removedAt) return false;
      if (Date.now() - removedAt > 60000) {
        recentlyRemovedFriendIds.delete(id);
        return false;
      }
      // If re-added strictly after removal, clear removal block
      if (addedAt && addedAt > removedAt + 1500) {
        recentlyRemovedFriendIds.delete(id);
        return false;
      }
      return true;
    };

    const rebuildCurrentFriendsMap = () => {
      const next: { [id: string]: Friend } = {};
      const fsCombined: { [id: string]: Friend } = { ...fsLegacyFriendsMap, ...fsCanonicalFriendsMap };
      const rtdbCombined: { [id: string]: Friend } = { ...rtdbLegacyFriendsMap, ...rtdbCanonicalFriendsMap };
      if (hasFsServerFriends) {
        Object.entries(fsCombined).forEach(([id, f]) => {
          if (!isRecentlyRemoved(id, Number(f.addedAt))) next[id] = f;
        });
        Object.entries(apiFriendsMap).forEach(([id, f]) => {
          if (!next[id] && !isRecentlyRemoved(id, Number(f.addedAt))) {
            next[id] = f;
          }
        });
        Object.entries(rtdbCombined).forEach(([id, f]) => {
          if (!next[id] && !isRecentlyRemoved(id, Number(f.addedAt)) && (Number(f.addedAt) || 0) >= lastFsFriendsSyncAt - 4000) {
            next[id] = f;
          }
        });
      } else {
        Object.entries(currentFriendsMap).forEach(([id, f]) => {
          if (!isRecentlyRemoved(id, Number(f.addedAt))) next[id] = f;
        });
        Object.entries(apiFriendsMap).forEach(([id, f]) => {
          if (!isRecentlyRemoved(id, Number(f.addedAt))) next[id] = f;
        });
        Object.entries(rtdbCombined).forEach(([id, f]) => {
          if (!isRecentlyRemoved(id, Number(f.addedAt))) next[id] = f;
        });
        Object.entries(fsCombined).forEach(([id, f]) => {
          if (!isRecentlyRemoved(id, Number(f.addedAt))) next[id] = f;
        });
      }
      currentFriendsMap = next;
    };

    const emitUpdatedFriends = () => {
      const now = getServerNowMs();
      const list = Object.values(currentFriendsMap).map((f) => {
        const fId = f.friendId || f.id;
        const seen = lastSeenMap.get(fId) ?? (f as any).lastSeen ?? 0;
        const isOnline =
          rtdbOnlineSet.has(fId) &&
          seen > 0 &&
          now - seen <= PRESENCE_OFFLINE_TIMEOUT_MS;
        return {
          ...f,
          isOnline,
          ...(seen ? { lastSeen: seen } : {}),
          status: isOnline ? (onlineStatusMap.get(fId) || f.status || 'online') : 'offline'
        };
      });
      sharedEntry.latest = list;
      listeners.forEach((cb) => {
        try {
          cb(list);
        } catch {}
      });
    };

    const fetchFriendsFromRest = () => {
      if (typeof fetch !== 'function' || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      fetch(`/api/friends/${encodeURIComponent(currentUserId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((res) => {
          if (!res?.ok || !Array.isArray(res.friends)) return;
          const nextApi: { [id: string]: Friend } = {};
          res.friends.forEach((data: any) => {
            const fId = String(data?.friendId || data?.id || '');
            if (!fId) return;
            nextApi[fId] = {
              id: fId,
              friendId: fId,
              name: data.name || 'صديق',
              avatar: data.avatar || '',
              countryFlag: data.countryFlag || '🇪🇬',
              role: data.role || 'عضو مميز',
              vipBadge: data.vipBadge || '',
              bio: data.bio || '',
              status: data.status,
              addedAt: Number(data.addedAt) || getServerNowMs(),
            };
          });
          apiFriendsMap = nextApi;
          rebuildCurrentFriendsMap();
          try {
            localStorage.setItem(localKey, JSON.stringify(Object.values(currentFriendsMap)));
          } catch {}
          emitUpdatedFriends();
        })
        .catch(() => {});
    };

    emitUpdatedFriends();
    fetchFriendsFromRest();

    let unsubFirestore: (() => void) | null = null;
    let unsubFirestoreCanonical: (() => void) | null = null;
    let unsubRtdbCanonicalFriends: (() => void) | null = null;
    let unsubRtdbFriends: (() => void) | null = null;
    let unsubRtdbPresence: (() => void) | null = null;

    const parseFirestoreFriendsSnap = (snapshot: any, target: { [id: string]: Friend }, reportErr: boolean) => {
      if (snapshot.metadata?.fromCache && snapshot.empty && Object.keys(currentFriendsMap).length > 0) {
        return;
      }
      const nextMap: { [id: string]: Friend } = {};
      snapshot.docs.forEach((docSnap: any) => {
        const data = docSnap.data();
        const fId = docSnap.id;
        nextMap[fId] = {
          id: fId,
          friendId: fId,
          name: data.name || 'صديق',
          avatar: data.avatar || '',
          countryFlag: data.countryFlag || '🇪🇬',
          role: data.role || 'عضو مميز',
          vipBadge: data.vipBadge || '',
          bio: data.bio || '',
          status: data.status,
          addedAt: data.addedAt || getServerNowMs()
        };
      });
      Object.keys(target).forEach((k) => delete target[k]);
      Object.assign(target, nextMap);
      if (reportErr && !snapshot.metadata?.fromCache) {
        hasFsServerFriends = true;
        lastFsFriendsSyncAt = getServerNowMs();
      }
      rebuildCurrentFriendsMap();
      try {
        localStorage.setItem(localKey, JSON.stringify(Object.values(currentFriendsMap)));
      } catch {}
      emitUpdatedFriends();
    };

    if (db && !isFirestoreQuotaExceeded) {
      try {
        const friendsCol = query(collection(db, 'users', currentUserId, 'friends'), limit(100));
        unsubFirestore = onSnapshot(
          friendsCol,
          (snapshot) => parseFirestoreFriendsSnap(snapshot, fsLegacyFriendsMap, true),
          (err) => {
            handleFirestoreError(err, OperationType.LIST, `users/${currentUserId}/friends`);
          }
        );

        unsubFirestoreCanonical = onSnapshot(
          query(collection(db, 'friends', currentUserId, 'items'), limit(100)),
          (snapshot) => parseFirestoreFriendsSnap(snapshot, fsCanonicalFriendsMap, false),
          (err) => {
            if (isQuotaExhaustedError(err)) {
              handleFirestoreError(err, OperationType.LIST, `friends/${currentUserId}/items`);
            }
          }
        );
      } catch {}
    }

    const parseRtdbFriendsSnap = (snap: any, target: { [id: string]: Friend }) => {
      const val = snap.val();
      const nextRtdb: { [id: string]: Friend } = {};
      if (val && typeof val === 'object') {
        Object.entries(val).forEach(([fId, data]: [string, any]) => {
          if (!data || typeof data !== 'object') return;
          nextRtdb[fId] = {
            id: fId,
            friendId: fId,
            name: data.name || 'صديق',
            avatar: data.avatar || '',
            countryFlag: data.countryFlag || '🇪🇬',
            role: data.role || 'عضو مميز',
            vipBadge: data.vipBadge || '',
            bio: data.bio || '',
            status: data.status,
            addedAt: Number(data.addedAt) || getServerNowMs(),
          };
        });
      }
      Object.keys(target).forEach((k) => delete target[k]);
      Object.assign(target, nextRtdb);
      rebuildCurrentFriendsMap();
      try {
        localStorage.setItem(localKey, JSON.stringify(Object.values(currentFriendsMap)));
      } catch {}
      emitUpdatedFriends();
    };

    if (rtdb) {
      try {
        unsubRtdbCanonicalFriends = onValue(
          ref(rtdb, `friends/${currentUserId}`),
          (snap) => parseRtdbFriendsSnap(snap, rtdbCanonicalFriendsMap),
          () => {}
        );
      } catch {}
      try {
        unsubRtdbFriends = onValue(
          ref(rtdb, `users/${currentUserId}/friends`),
          (snap) => parseRtdbFriendsSnap(snap, rtdbLegacyFriendsMap),
          () => {}
        );
      } catch {}
    }

    unsubRtdbPresence = subscribeSharedRtdbPresence((val) => {
      const now = getServerNowMs();
      rtdbOnlineSet.clear();
      if (val && typeof val === 'object') {
        Object.entries(val).forEach(([uid, uData]: [string, any]) => {
          if (!uData || typeof uData !== 'object') return;
          const seen = resolveTimestampMs(uData.lastSeen ?? uData.lastSeenMs) || 0;
          if (seen > (lastSeenMap.get(uid) || 0)) lastSeenMap.set(uid, seen);
          const flagOnline = uData.isOnline === true || uData.online === true;
          if (flagOnline && uData.status !== 'offline' && seen > 0 && now - seen <= PRESENCE_OFFLINE_TIMEOUT_MS) {
            rtdbOnlineSet.add(uid);
            onlineStatusMap.set(uid, (uData.status as User['status']) || 'online');
          } else {
            onlineStatusMap.delete(uid);
          }
        });
      }
      emitUpdatedFriends();
    });

    const applyRemovedFriend = (fid: string) => {
      if (!fid) return;
      recentlyRemovedFriendIds.set(fid, Date.now());
      delete currentFriendsMap[fid];
      delete fsLegacyFriendsMap[fid];
      delete fsCanonicalFriendsMap[fid];
      delete rtdbLegacyFriendsMap[fid];
      delete rtdbCanonicalFriendsMap[fid];
      delete apiFriendsMap[fid];
      try {
        localStorage.setItem(localKey, JSON.stringify(Object.values(currentFriendsMap)));
      } catch {}
      emitUpdatedFriends();
    };

    const unsubSocketFriends = realtimeSocket.subscribeToFriendEvents((ev) => {
      if (ev.type === 'FRIEND_REMOVED') {
        if (ev.userId === currentUserId && ev.friendId) {
          applyRemovedFriend(ev.friendId);
        } else if (ev.friendId === currentUserId && ev.userId) {
          applyRemovedFriend(ev.userId);
        }
      } else if (ev.type === 'FRIEND_ACCEPTED' && (ev.userId === currentUserId || ev.friendId === currentUserId)) {
        const fid = ev.userId === currentUserId ? ev.friendId : ev.userId;
        if (fid) {
          recentlyRemovedFriendIds.delete(fid);
          if (!apiFriendsMap[fid] && !fsCanonicalFriendsMap[fid] && !fsLegacyFriendsMap[fid]) {
            apiFriendsMap[fid] = {
              id: fid,
              friendId: fid,
              name: ev.friendName || 'صديق',
              avatar: ev.friendAvatar || '',
              countryFlag: '🇪🇬',
              role: 'عضو مميز',
              vipBadge: '',
              bio: '',
              addedAt: getServerNowMs(),
            };
          }
          rebuildCurrentFriendsMap();
          try {
            localStorage.setItem(localKey, JSON.stringify(Object.values(currentFriendsMap)));
          } catch {}
          emitUpdatedFriends();
          fetchFriendsFromRest();
        }
      } else if (ev.type === 'FRIENDS_LIST_UPDATED' && ev.userId === currentUserId && Array.isArray(ev.friends)) {
        const nextApi: { [id: string]: Friend } = {};
        ev.friends.forEach((data: any) => {
          const fId = String(data?.friendId || data?.id || '');
          if (!fId) return;
          recentlyRemovedFriendIds.delete(fId);
          nextApi[fId] = {
            id: fId,
            friendId: fId,
            name: data.name || 'صديق',
            avatar: data.avatar || '',
            countryFlag: data.countryFlag || '🇪🇬',
            role: data.role || 'عضو مميز',
            vipBadge: data.vipBadge || '',
            bio: data.bio || '',
            status: data.status,
            addedAt: Number(data.addedAt) || getServerNowMs(),
          };
        });
        apiFriendsMap = nextApi;
        if (ev.friendId) recentlyRemovedFriendIds.delete(ev.friendId);
        rebuildCurrentFriendsMap();
        try {
          localStorage.setItem(localKey, JSON.stringify(Object.values(currentFriendsMap)));
        } catch {}
        emitUpdatedFriends();
      }
    });

    const unsubSocketReconnect = realtimeSocket.subscribeToReconnectSuccess(() => {
      fetchFriendsFromRest();
    });

    const handleBroadcast = (e: MessageEvent) => {
      if (e.data?.type === 'FRIEND_REMOVED') {
        if (e.data.userId === currentUserId && e.data.friendId) {
          applyRemovedFriend(String(e.data.friendId));
        } else if (e.data.friendId === currentUserId && e.data.userId) {
          applyRemovedFriend(String(e.data.userId));
        }
      } else if (e.data?.type === 'FRIENDS_LIST_UPDATED' && (!e.data.userId || e.data.userId === currentUserId)) {
        if (e.data.friend && (e.data.friend.friendId || e.data.friend.id)) {
          const fid = String(e.data.friend.friendId || e.data.friend.id);
          recentlyRemovedFriendIds.delete(fid);
          apiFriendsMap[fid] = e.data.friend;
        }
        const local = loadLocal();
        local.forEach((f) => {
          const id = f.friendId || f.id;
          if (id && !isRecentlyRemoved(id, Number(f.addedAt))) {
            currentFriendsMap[id] = f;
          }
        });
        rebuildCurrentFriendsMap();
        emitUpdatedFriends();
      } else if (e.data?.type === 'USER_PROFILE_SYNC' && e.data.userId && e.data.user?.status) {
        onlineStatusMap.set(e.data.userId, e.data.user.status);
        emitUpdatedFriends();
      }
    };
    const handleLocalSync = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail) {
        handleBroadcast({ data: detail } as MessageEvent);
      }
    };
    liveChatBus?.addEventListener('message', handleBroadcast);
    if (typeof window !== 'undefined') {
      window.addEventListener('shat_masr_sync_event', handleLocalSync);
    }

    sharedEntry.cleanup = () => {
      if (unsubFirestore) unsubFirestore();
      if (unsubFirestoreCanonical) unsubFirestoreCanonical();
      if (unsubRtdbCanonicalFriends) unsubRtdbCanonicalFriends();
      if (unsubRtdbFriends) unsubRtdbFriends();
      if (unsubRtdbPresence) unsubRtdbPresence();
      unsubSocketFriends();
      unsubSocketReconnect();
      liveChatBus?.removeEventListener('message', handleBroadcast);
      if (typeof window !== 'undefined') {
        window.removeEventListener('shat_masr_sync_event', handleLocalSync);
      }
    };

    sharedFriendsSubs.set(currentUserId, sharedEntry);
    entry = sharedEntry;
  }

  entry.listeners.add(onFriends);
  try {
    onFriends(entry.latest);
  } catch {}

  return () => {
    const active = sharedFriendsSubs.get(currentUserId);
    if (!active) return;
    active.listeners.delete(onFriends);
    if (active.listeners.size === 0) {
      active.cleanup();
      sharedFriendsSubs.delete(currentUserId);
    }
  };
}

export async function removeFriendInDB(currentUserId: string, friendId: string): Promise<void> {
  if (!currentUserId || !friendId) return;
  const localKey = `user_friends_${currentUserId}`;
  try {
    const raw = localStorage.getItem(localKey);
    if (raw) {
      const list: Friend[] = JSON.parse(raw);
      const filtered = list.filter(f => (f.friendId || f.id) !== friendId);
      localStorage.setItem(localKey, JSON.stringify(filtered));
    }
    const resKey = `resolved_friend_reqs_${currentUserId}`;
    const resRaw = localStorage.getItem(resKey);
    if (resRaw) {
      const parsed = JSON.parse(resRaw);
      if (parsed?.idsMap) {
        delete parsed.idsMap[`freq_${friendId}_${currentUserId}`];
        delete parsed.idsMap[`freq_${currentUserId}_${friendId}`];
      }
      if (parsed?.sendersMap) delete parsed.sendersMap[friendId];
      localStorage.setItem(resKey, JSON.stringify(parsed));
    }
  } catch {}

  const reqIdA = `freq_${friendId}_${currentUserId}`;
  const reqIdB = `freq_${currentUserId}_${friendId}`;

  if (rtdb) {
    Promise.allSettled([
      remove(ref(rtdb, `friends/${currentUserId}/${friendId}`)),
      remove(ref(rtdb, `friends/${friendId}/${currentUserId}`)),
      remove(ref(rtdb, `users/${currentUserId}/friends/${friendId}`)),
      remove(ref(rtdb, `users/${friendId}/friends/${currentUserId}`)),
      set(ref(rtdb, `friendRequests/${currentUserId}/${reqIdA}`), null),
      set(ref(rtdb, `friendRequests/${friendId}/${reqIdB}`), null),
      set(ref(rtdb, `users/${currentUserId}/outgoing_friend_requests/${friendId}`), null),
      set(ref(rtdb, `users/${friendId}/outgoing_friend_requests/${currentUserId}`), null),
    ]).catch(() => {});
  }

  if (db) {
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', currentUserId, 'friends', friendId));
      batch.delete(doc(db, 'users', friendId, 'friends', currentUserId));
      batch.delete(doc(db, 'friends', currentUserId, 'items', friendId));
      batch.delete(doc(db, 'friends', friendId, 'items', currentUserId));
      batch.set(
        doc(db, 'users', currentUserId),
        { friends: arrayRemove(friendId), updatedAt: serverTimestamp() },
        { merge: true }
      );
      batch.set(
        doc(db, 'users', friendId),
        { friends: arrayRemove(currentUserId), updatedAt: serverTimestamp() },
        { merge: true }
      );
      batch.delete(doc(db, 'friendRequests', reqIdA));
      batch.delete(doc(db, 'friendRequests', reqIdB));
      batch.delete(doc(db, 'friendRequests', currentUserId, 'requests', reqIdA));
      batch.delete(doc(db, 'friendRequests', friendId, 'requests', reqIdB));
      await batch.commit();
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `users/${currentUserId}/friends/${friendId}`);
    }
  }

  fetch('/api/friends/remove', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: currentUserId, friendId }),
  }).catch(() => {});

  realtimeSocket.sendRemoveFriend(currentUserId, friendId);

  const remPayloadA = { type: 'FRIEND_REMOVED', userId: currentUserId, friendId };
  const remPayloadB = { type: 'FRIEND_REMOVED', userId: friendId, friendId: currentUserId };
  const updPayload = { type: 'FRIENDS_LIST_UPDATED', userId: currentUserId, removedFriendId: friendId };
  liveChatBus?.postMessage(remPayloadA);
  liveChatBus?.postMessage(remPayloadB);
  liveChatBus?.postMessage(updPayload);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: remPayloadA }));
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: remPayloadB }));
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: updPayload }));
  }
}

export async function submitUserRating(
  fromUserId: string,
  toUserId: string,
  points: number
): Promise<number> {
  const userRatingsKey = `user_ratings_${toUserId}`;
  let newTotal = points;
  try {
    const current = Number(localStorage.getItem(userRatingsKey) || '0');
    newTotal = current + points;
    localStorage.setItem(userRatingsKey, newTotal.toString());
  } catch {}

  if (rtdb) {
    try {
      const userRatingRef = ref(rtdb, `users/${toUserId}/ratingPoints`);
      await set(userRatingRef, newTotal);
    } catch {}
  }

  if (db) {
    try {
      const userRef = doc(db, 'users', toUserId);
      await updateDoc(userRef, {
        ratingPoints: increment(points)
      });
    } catch {}
  }

  liveChatBus?.postMessage({
    type: 'USER_RATED',
    toUserId,
    ratingPoints: newTotal
  });

  return newTotal;
}

export async function awardBadgeToUser(
  userId: string,
  badgeTitle: string
): Promise<string[]> {
  const badgesKey = `user_badges_${userId}`;
  let updatedBadges: string[] = [];
  try {
    const existing = localStorage.getItem(badgesKey);
    const list: string[] = existing ? JSON.parse(existing) : [];
    if (!list.includes(badgeTitle)) {
      list.push(badgeTitle);
    }
    updatedBadges = list;
    localStorage.setItem(badgesKey, JSON.stringify(list));
  } catch {}

  if (rtdb) {
    try {
      const userBadgesRef = ref(rtdb, `users/${userId}/badges`);
      await set(userBadgesRef, updatedBadges);
    } catch {}
  }

  if (db) {
    try {
      const userRef = doc(db, 'users', userId);
      await setDoc(userRef, { badges: updatedBadges }, { merge: true });
    } catch {}
  }

  return updatedBadges;
}

// ==========================================
// 7. PRIVATE ROOM JOIN REQUESTS & ACCESS
// ==========================================

export interface RoomJoinRequest {
  userId: string;
  userName: string;
  userAvatar?: string;
  requestedAt: number;
  status: 'pending' | 'accepted' | 'rejected';
}

export interface OwnerRoomJoinRequest extends RoomJoinRequest {
  id: string;
  roomId: string;
  roomTitle?: string;
  ownerId?: string;
}

export async function sendRoomJoinRequest(
  roomId: string,
  user: User,
  roomMeta?: { roomTitle?: string; ownerId?: string }
): Promise<boolean> {
  const now = Date.now();
  const reqPayload: RoomJoinRequest = {
    userId: user.id,
    userName: user.name,
    userAvatar: user.avatar,
    requestedAt: now,
    status: 'pending'
  };

  if (rtdb) {
    try {
      const reqRef = ref(rtdb, `room_join_requests/${roomId}/${user.id}`);
      await set(reqRef, reqPayload);
    } catch (e) {
      console.warn("RTDB join request write notice:", e);
    }
  }

  if (db) {
    try {
      let resolvedOwnerId = roomMeta?.ownerId || '';
      let resolvedRoomTitle = roomMeta?.roomTitle || '';
      if (!resolvedOwnerId) {
        const roomSnap = await getDoc(doc(db, 'rooms', roomId)).catch(() => null);
        if (roomSnap?.exists()) {
          const rData = roomSnap.data() as any;
          resolvedOwnerId = String(rData?.ownerId || rData?.hostId || '');
          if (!resolvedRoomTitle && rData?.title) resolvedRoomTitle = String(rData.title);
        }
      }
      if (resolvedOwnerId && resolvedOwnerId !== user.id) {
        const fsReqId = `${roomId}_${user.id}`;
        await setDoc(
          doc(db, 'users', resolvedOwnerId, 'room_join_requests', fsReqId),
          {
            id: fsReqId,
            roomId,
            roomTitle: resolvedRoomTitle || 'غرفتك',
            ownerId: resolvedOwnerId,
            userId: user.id,
            userName: user.name || 'عضو شات مصر',
            userAvatar: user.avatar || '',
            requestedAt: now,
            status: 'pending',
            createdAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `room_join_requests/${roomId}`);
    }
  }

  liveChatBus?.postMessage({
    type: 'ROOM_JOIN_REQUEST',
    roomId,
    request: reqPayload
  });

  return true;
}

export function subscribeToRoomJoinRequests(
  roomId: string,
  onRequests: (reqs: RoomJoinRequest[]) => void
): () => void {
  if (rtdb) {
    try {
      const requestsRef = ref(rtdb, `room_join_requests/${roomId}`);
      const unsub = onValue(requestsRef, (snapshot) => {
        const val = snapshot.val();
        if (val) {
          const list: RoomJoinRequest[] = Object.values(val);
          onRequests(list.filter(r => r.status === 'pending'));
        } else {
          onRequests([]);
        }
      });
      return unsub;
    } catch {}
  }
  return () => {};
}

export async function resolveRoomJoinRequest(
  roomId: string,
  userId: string,
  status: 'accepted' | 'rejected',
  meta?: { ownerId?: string; roomTitle?: string; approverUser?: User }
): Promise<void> {
  if (rtdb) {
    try {
      const reqRef = ref(rtdb, `room_join_requests/${roomId}/${userId}`);
      if (status === 'accepted') {
        await update(reqRef, { status: 'accepted' });
        const allowedRef = ref(rtdb, `rooms_allowed/${roomId}/${userId}`);
        await set(allowedRef, true);
      } else {
        await set(reqRef, null);
      }
    } catch (e) {
      console.warn("RTDB resolve request notice:", e);
    }
  }

  if (db) {
    try {
      if (meta?.ownerId) {
        const fsReqId = `${roomId}_${userId}`;
        await setDoc(
          doc(db, 'users', meta.ownerId, 'room_join_requests', fsReqId),
          { status, resolvedAt: Date.now() },
          { merge: true }
        ).catch(() => {});
      }
      if (status === 'accepted') {
        await setDoc(
          doc(db, 'rooms', roomId),
          { allowedUserIds: arrayUnion(userId) },
          { merge: true }
        ).catch(() => {});
        if (meta?.approverUser?.id) {
          await sendRoomInvitation({
            roomId,
            roomTitle: meta.roomTitle || 'الغرفة',
            isPrivate: true,
            fromUser: meta.approverUser,
            targetUserId: userId,
          }).catch(() => {});
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `resolve_room_join_request/${roomId}/${userId}`);
    }
  }

  liveChatBus?.postMessage({
    type: 'ROOM_JOIN_RESOLVED',
    roomId,
    userId,
    status
  });
}

// ==========================================
// 8. FIREBASE PHONE AUTHENTICATION & OTP
// ==========================================

let phoneRecaptchaVerifier: RecaptchaVerifier | null = null;
let activeConfirmationResult: ConfirmationResult | null = null;

export function setupPhoneRecaptcha(containerId: string = 'recaptcha-container'): RecaptchaVerifier | null {
  if (!auth || typeof window === 'undefined') return null;
  try {
    const container = document.getElementById(containerId);
    if (!container) {
      console.warn(`reCAPTCHA container #${containerId} not found in DOM`);
      return null;
    }
    
    // Clear any previous verifier
    if (phoneRecaptchaVerifier) {
      try {
        phoneRecaptchaVerifier.clear();
      } catch (e) {
        // ignore
      }
      phoneRecaptchaVerifier = null;
    }

    phoneRecaptchaVerifier = new RecaptchaVerifier(auth, containerId, {
      size: 'invisible',
      callback: () => {
        // reCAPTCHA solved
      },
      'expired-callback': () => {
        console.warn('reCAPTCHA expired');
      }
    });

    return phoneRecaptchaVerifier;
  } catch (err) {
    console.warn('Error setting up RecaptchaVerifier:', err);
    return null;
  }
}

export async function sendFirebasePhoneOtp(
  phoneNumber: string, 
  containerId: string = 'recaptcha-container'
): Promise<{ success: boolean; error?: string }> {
  if (!auth) {
    return { success: false, error: 'خدمة Firebase Auth غير متاحة حالياً.' };
  }

  try {
    let verifier = phoneRecaptchaVerifier;
    if (!verifier) {
      verifier = setupPhoneRecaptcha(containerId);
    }
    if (!verifier) {
      return { success: false, error: 'تعذر تهيئة اختبار الأمان reCAPTCHA في المتصفح.' };
    }

    const confirmationResult = await signInWithPhoneNumber(auth, phoneNumber, verifier);
    activeConfirmationResult = confirmationResult;
    return { success: true };
  } catch (error: any) {
    console.error('Error sending OTP:', error);
    // Reset recaptcha on error so user can retry
    if (phoneRecaptchaVerifier) {
      try {
        phoneRecaptchaVerifier.clear();
      } catch (e) {}
      phoneRecaptchaVerifier = null;
    }
    let msg = 'فشل إرسال رمز التحقق. تأكد من تفعيل مزود Phone في Firebase Console وصحة رقم الهاتف بالصيغة الدولية.';
    if (error?.code === 'auth/invalid-phone-number') {
      msg = 'رقم الهاتف غير صالح. يرجى كتابة الرقم بالصيغة الدولية مع رمز الدولة (مثال: 201012345678+).';
    } else if (error?.code === 'auth/quota-exceeded' || error?.code === 'auth/too-many-requests') {
      msg = 'تم تجاوز الحد الأقصى لرسائل SMS اليومية. يمكنك استخدام أرقام الاختبار في Firebase Console أو المحاولة لاحقاً.';
    } else if (error?.code === 'auth/operation-not-allowed') {
      msg = 'تسجيل الدخول بالهاتف غير مفعّل في Firebase Console. يرجى تفعيله من Authentication > Sign-in method > Phone.';
    } else if (error?.message) {
      msg = error.message;
    }
    return { success: false, error: msg };
  }
}

export async function verifyFirebasePhoneOtp(
  otpCode: string,
  currentUser: User
): Promise<{ success: boolean; user?: User; error?: string }> {
  if (!activeConfirmationResult) {
    return { success: false, error: 'لا يوجد طلب تحقق نشط حالياً. يرجى إرسال الرمز أولاً.' };
  }

  try {
    const userCredential = await activeConfirmationResult.confirm(otpCode);
    const firebaseUser = userCredential.user;
    const phone = firebaseUser.phoneNumber || currentUser.phoneNumber || '';
    const newUid = firebaseUser.uid;

    const cleanedBadges = (currentUser.badges || []).filter((b) => !b.includes('زائر'));
    const nextRole = currentUser.role === 'guest' ? 'member' : currentUser.role;
    const nextVipBadge =
      currentUser.vipBadge && currentUser.vipBadge.includes('زائر')
        ? 'عضو موثق 📱'
        : currentUser.vipBadge;

    const updatedUser: User = {
      ...currentUser,
      id: newUid,
      phoneNumber: phone,
      isPhoneVerified: true,
      isGuest: false,
      role: nextRole,
      vipBadge: nextVipBadge,
      badges: Array.from(new Set([...cleanedBadges, 'حساب موثق 📱']))
    };

    // Sync to Firestore & Realtime DB
    await syncUserProfileToFirebase(updatedUser);

    // Save locally for persistence
    if (typeof window !== 'undefined') {
      localStorage.setItem('arab_chat_userId', newUid);
      saveCompactUserToStorage(updatedUser);
    }

    return { success: true, user: updatedUser };
  } catch (error: any) {
    console.error('Error verifying OTP:', error);
    let msg = 'رمز التحقق (OTP) غير صحيح أو انتهت صلاحيته.';
    if (error?.code === 'auth/invalid-verification-code') {
      msg = 'رمز التحقق الذي أدخلته غير صحيح. تأكد من الأرقام الستة وحاول مجدداً.';
    } else if (error?.code === 'auth/code-expired') {
      msg = 'انتهت صلاحية رمز التحقق. يرجى طلب رمز جديد.';
    }
    return { success: false, error: msg };
  }
}

// 12. Google Authentication via Firebase Auth (preserves existing saved custom name & avatar)
export async function signInWithGoogle(
  currentUser: User
): Promise<{ success: boolean; user?: User; error?: string }> {
  if (!auth) {
    return { success: false, error: 'خدمة Firebase Auth غير متاحة حالياً.' };
  }

  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const userCredential = await Promise.race([
      signInWithPopup(auth, provider),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject({ code: 'auth/popup-timeout', message: 'انتهت مهلة نافذة تسجيل الدخول. يرجى المحاولة مرة أخرى.' }), 60000)
      ),
    ]);
    const firebaseUser = userCredential.user;
    const email = (firebaseUser.email || '').toLowerCase().trim();
    const newUid = firebaseUser.uid;
    const isOwner = email === 'samielsayed555@gmail.com';
    const googleDisplayName = (firebaseUser.displayName || '').trim();
    const googlePhotoURL = (firebaseUser.photoURL || '').trim();

    // Load previously persisted Firestore, RTDB & local profile for this Google UID so custom edits are NEVER overwritten
    let remoteSavedProfile: Partial<User> | null = null;
    if (rtdb && newUid) {
      try {
        const [rootSnap, liveSnap, rankSnap] = await Promise.all([
          get(ref(rtdb, `users/${newUid}`)).catch(() => null),
          get(ref(rtdb, `users/${newUid}/live_profile`)).catch(() => null),
          get(ref(rtdb, `app_config/user_ranks/${newUid}`)).catch(() => null),
        ]);
        const rootVal = rootSnap?.exists() ? rootSnap.val() : null;
        const liveVal = liveSnap?.exists() ? liveSnap.val() : null;
        const rankVal = rankSnap?.exists() ? rankSnap.val() : null;
        if (rootVal || liveVal || rankVal) {
          remoteSavedProfile = {
            ...(rootVal && typeof rootVal === 'object' ? rootVal : {}),
            ...(liveVal && typeof liveVal === 'object' ? liveVal : {}),
            ...(rankVal && typeof rankVal === 'object' ? rankVal : {}),
          };
        }
      } catch {}
    }
    if (db && newUid && !isFirestoreQuotaExceeded) {
      try {
        const userRef = doc(db, 'users', newUid);
        const serverSnap = await Promise.race([
          getDocFromServer(userRef).catch(() => getDoc(userRef).catch(() => null)),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
        ]);
        if (serverSnap && serverSnap.exists()) {
          const fsData = serverSnap.data({ serverTimestamps: 'estimate' }) as Partial<User>;
          remoteSavedProfile = {
            ...fsData,
            ...(remoteSavedProfile || {}),
          };
        }
      } catch {}
    }
    const localSavedCustom = readSavedCustomProfile(newUid);

    const savedName = (remoteSavedProfile?.name || localSavedCustom?.name || '').trim();
    const savedAvatar = (remoteSavedProfile?.avatar || localSavedCustom?.avatar || '').trim();
    const savedGoogleName = (remoteSavedProfile?.googleDisplayName || localSavedCustom?.googleDisplayName || '').trim();
    const savedGooglePhoto = (remoteSavedProfile?.googlePhotoURL || localSavedCustom?.googlePhotoURL || '').trim();

    const isDefaultGuestName = (n: string) => !n || n.startsWith('زائر_') || n === 'ضيف عربي' || n === 'عضو شات مصر';
    const hasCustomName =
      Boolean(remoteSavedProfile?.hasCustomName || localSavedCustom?.hasCustomName) ||
      Boolean(savedName && !isDefaultGuestName(savedName) && savedName !== googleDisplayName && savedName !== savedGoogleName);

    const isDefaultOrLegacyAvatar = (a: string) => !a || a.includes('dicebear.com');
    const hasCustomAvatar =
      Boolean(remoteSavedProfile?.hasCustomAvatar || localSavedCustom?.hasCustomAvatar) ||
      Boolean(savedAvatar && !isDefaultOrLegacyAvatar(savedAvatar) && savedAvatar !== googlePhotoURL && savedAvatar !== savedGooglePhoto);

    const resolvedName =
      (hasCustomName && savedName ? savedName : '') ||
      (savedName && !isDefaultGuestName(savedName) ? savedName : '') ||
      googleDisplayName ||
      'عضو شات مصر';

    const resolvedAvatar =
      (hasCustomAvatar && savedAvatar ? savedAvatar : '') ||
      (savedAvatar && !isDefaultOrLegacyAvatar(savedAvatar) ? savedAvatar : '') ||
      googlePhotoURL ||
      CURRENT_USER.avatar;

    // Strict account isolation: NEVER copy another account's fields from previous currentUser
    const baseMerged: User = {
      ...CURRENT_USER,
      ...(remoteSavedProfile || {}),
    };

    const cleanedBadges = (baseMerged.badges || []).filter((b) => !b.includes('زائر'));
    const nextRole = isOwner
      ? 'owner'
      : baseMerged.role === 'owner' || baseMerged.role === 'guest'
      ? 'member'
      : baseMerged.role || 'member';
    const nextVipBadge = isOwner
      ? 'المالك الحصري 👑'
      : baseMerged.vipBadge && baseMerged.vipBadge.includes('زائر')
      ? 'عضو مسجل 🌐'
      : baseMerged.vipBadge || '';

    const updatedUser: User = {
      ...baseMerged,
      id: newUid,
      email: email,
      name: resolvedName,
      avatar: resolvedAvatar,
      hasCustomName,
      hasCustomAvatar,
      googleDisplayName,
      googlePhotoURL,
      isEmailVerified: Boolean(firebaseUser.emailVerified),
      authProvider: 'google',
      isGuest: false,
      role: nextRole,
      vipBadge: nextVipBadge,
      badges: Array.from(new Set([...cleanedBadges, 'حساب Google موثق 🌐', ...(isOwner ? ['الإدارة العليا ⭐'] : [])]))
    };

    if (isOwner) {
      localStorage.setItem('arab_chat_auth_email', email);
    } else {
      localStorage.removeItem('arab_chat_auth_email');
    }
    localStorage.setItem('arab_chat_userId', newUid);
    localStorage.setItem('shat_masr_has_entered', 'true');
    saveCompactUserToStorage(updatedUser);
    saveCustomProfileOverrides(updatedUser);

    await Promise.race([
      syncUserProfileToFirebase(updatedUser).catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 4000)),
    ]);

    return { success: true, user: updatedUser };
  } catch (error: any) {
    console.error('Error signing in with Google:', error);
    let msg = 'تعذر تسجيل الدخول بحساب Google.';
    if (error?.code === 'auth/popup-closed-by-user' || error?.code === 'auth/cancelled-popup-request') {
      msg = 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
    } else if (error?.code === 'auth/popup-blocked') {
      msg = 'قام المتصفح بحظر النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع.';
    } else if (error?.code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      msg = `نطاق الموقع الحالي (${host}) غير مصرح به في إعدادات Firebase Authentication.`;
    } else if (error?.code === 'auth/operation-not-allowed') {
      msg = 'تسجيل الدخول بحساب Google غير مفعل حالياً في إعدادات Firebase.';
    } else if (error?.code === 'auth/network-request-failed') {
      msg = 'تعذر الاتصال بخوادم Google. يرجى التحقق من اتصال الإنترنت والمحاولة مرة أخرى.';
    } else if (error?.message) {
      msg = error.message;
    }
    return { success: false, error: msg };
  }
}

export async function restoreAuthenticatedUserProfile(
  firebaseUser: {
    uid: string;
    email?: string | null;
    displayName?: string | null;
    photoURL?: string | null;
    emailVerified?: boolean;
    phoneNumber?: string | null;
  },
  fallbackUser?: User | null
): Promise<User> {
  const uid = firebaseUser.uid;
  const email = (firebaseUser.email || '').toLowerCase().trim();
  const isOwner = email === PRIMARY_OWNER_EMAIL.toLowerCase().trim() && firebaseUser.emailVerified === true;
  const googleDisplayName = (firebaseUser.displayName || '').trim();
  const googlePhotoURL = (firebaseUser.photoURL || '').trim();

  let rtdbProfile: Partial<User> | null = null;
  let rtdbRank: Partial<User> | null = null;
  if (rtdb && uid) {
    try {
      const [rootSnap, liveSnap, rankSnap] = await Promise.all([
        get(ref(rtdb, `users/${uid}`)).catch(() => null),
        get(ref(rtdb, `users/${uid}/live_profile`)).catch(() => null),
        get(ref(rtdb, `app_config/user_ranks/${uid}`)).catch(() => null),
      ]);
      const rootVal = rootSnap?.exists() ? rootSnap.val() : null;
      const liveVal = liveSnap?.exists() ? liveSnap.val() : null;
      const rankVal = rankSnap?.exists() ? rankSnap.val() : null;
      if (rootVal || liveVal) {
        rtdbProfile = {
          ...(rootVal && typeof rootVal === 'object' ? rootVal : {}),
          ...(liveVal && typeof liveVal === 'object' ? liveVal : {}),
        };
        delete (rtdbProfile as any).live_profile;
        delete (rtdbProfile as any).friends;
        delete (rtdbProfile as any).rtdb_notifications;
        delete (rtdbProfile as any).ludo_invites;
        delete (rtdbProfile as any).ludo_accepts;
        delete (rtdbProfile as any).outgoing_friend_requests;
      }
      if (rankVal && typeof rankVal === 'object') {
        rtdbRank = rankVal;
      }
    } catch {}
  }

  let fsProfile: Partial<User> | null = null;
  if (db && uid && !isFirestoreQuotaExceeded) {
    try {
      const snap = await Promise.race([
        getDoc(doc(db, 'users', uid)).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
      ]);
      if (snap && snap.exists()) {
        fsProfile = snap.data({ serverTimestamps: 'estimate' }) as Partial<User>;
      }
    } catch {}
  }

  const localSavedCustom = readSavedCustomProfile(uid);
  const sameFallback = fallbackUser && fallbackUser.id === uid ? fallbackUser : null;
  const mergedRemote: Partial<User> = {
    ...(fsProfile || {}),
    ...(rtdbProfile || {}),
    ...(rtdbRank || {}),
  };

  const isDefaultGuestName = (n?: string) =>
    !n || n.startsWith('زائر_') || n === 'ضيف عربي' || n === 'عضو شات مصر';
  const savedName = (mergedRemote.name || localSavedCustom?.name || sameFallback?.name || '').trim();
  const resolvedName =
    (!isDefaultGuestName(savedName) ? savedName : '') ||
    googleDisplayName ||
    'عضو شات مصر';

  const savedAvatar = (
    mergedRemote.avatar ||
    (mergedRemote as any).photoURL ||
    (mergedRemote as any).image ||
    localSavedCustom?.avatar ||
    sameFallback?.avatar ||
    ''
  ).trim();
  const resolvedAvatar =
    (savedAvatar && !isLegacyDicebearAvatar(savedAvatar) ? savedAvatar : '') ||
    googlePhotoURL ||
    getDefaultAvatarForGender(mergedRemote.gender === 'female' ? 'female' : 'male', uid);

  const cleanedBadges = (Array.isArray(mergedRemote.badges) ? mergedRemote.badges : sameFallback?.badges || []).filter(
    (b) => !String(b).includes('زائر')
  );
  const rawRole = mergedRemote.role || sameFallback?.role;
  const nextRole = isOwner
    ? 'owner'
    : rawRole === 'owner' || rawRole === 'guest' || !rawRole
    ? 'member'
    : rawRole;
  const nextVipBadge = isOwner
    ? 'المالك الحصري 👑'
    : mergedRemote.vipBadge && String(mergedRemote.vipBadge).includes('زائر')
    ? 'عضو مسجل 🌐'
    : mergedRemote.vipBadge || '';

  const restored: User = {
    ...CURRENT_USER,
    ...(sameFallback || {}),
    ...mergedRemote,
    id: uid,
    email: email || mergedRemote.email || sameFallback?.email || '',
    name: resolvedName,
    avatar: resolvedAvatar,
    hasCustomName: Boolean(mergedRemote.hasCustomName || localSavedCustom?.hasCustomName || (resolvedName && resolvedName !== googleDisplayName)),
    hasCustomAvatar: Boolean(mergedRemote.hasCustomAvatar || localSavedCustom?.hasCustomAvatar || (resolvedAvatar && resolvedAvatar !== googlePhotoURL)),
    googleDisplayName: googleDisplayName || mergedRemote.googleDisplayName || '',
    googlePhotoURL: googlePhotoURL || mergedRemote.googlePhotoURL || '',
    isEmailVerified: Boolean(firebaseUser.emailVerified),
    authProvider: 'google',
    isGuest: false,
    isOnline: true,
    status: (mergedRemote.status && mergedRemote.status !== 'offline' ? mergedRemote.status : sameFallback?.status) || 'online',
    role: nextRole,
    verified: Boolean(isOwner || mergedRemote.verified),
    vipBadge: nextVipBadge,
    badges: Array.from(new Set([...cleanedBadges, 'حساب Google موثق 🌐', ...(isOwner ? ['الإدارة العليا ⭐'] : [])])),
  };

  if (typeof window !== 'undefined') {
    if (isOwner) {
      localStorage.setItem('arab_chat_auth_email', PRIMARY_OWNER_EMAIL);
    }
    localStorage.setItem('arab_chat_userId', uid);
    localStorage.setItem('shat_masr_has_entered', 'true');
    saveCompactUserToStorage(restored);
    saveCustomProfileOverrides(restored);
  }

  syncUserProfileToFirebase(restored).catch(() => {});
  return restored;
}

// 13. Sign out user session
export async function logOutUser(): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem('arab_chat_auth_email');
    } catch {}
  }
  if (auth) {
    try {
      await signOut(auth);
    } catch (e) {
      console.warn('Sign out error:', e);
    }
  }
}

// ==========================================
// 14. DIRECT MESSAGING (Unified `privateChats/{chatId}/messages`)
// ==========================================
export function getConversationId(userId1: string, userId2: string): string {
  return [String(userId1 || '').trim(), String(userId2 || '').trim()].sort().join('_');
}

export function convIdHasUser(convId: string, userId: string): boolean {
  if (!convId || !userId) return false;
  return convId.startsWith(`${userId}_`) || convId.endsWith(`_${userId}`);
}

export function extractPeerIdFromConvId(convId: string, currentUserId: string): string {
  if (!convId || !currentUserId) return '';
  if (convId.startsWith(`${currentUserId}_`)) {
    return convId.slice(currentUserId.length + 1);
  }
  if (convId.endsWith(`_${currentUserId}`)) {
    return convId.slice(0, convId.length - currentUserId.length - 1);
  }
  return '';
}

function mapFirestoreDirectMessage(
  docSnap: QueryDocumentSnapshot<DocumentData>
): Message {
  const data = docSnap.data({ serverTimestamps: 'estimate' }) || {};
  const createdMs =
    resolveTimestampMs(data.createdAtMs) ??
    resolveTimestampMs(data.createdAt) ??
    resolveTimestampMs(data.timestamp) ??
    Date.now();
  const ts = resolveTimestampMs(data.timestamp) ?? createdMs;
  const msgId = String(data.id || docSnap.id);
  return {
    id: msgId,
    tempId: data.tempId || data.clientId || msgId,
    clientId: data.clientId || data.tempId || msgId,
    senderId: data.senderId || data.userId || '',
    senderName: data.senderName || data.userName || 'عضو شات مصر',
    senderAvatar: data.senderAvatar || data.userAvatar || '',
    senderRole: data.senderRole || 'member',
    senderVipBadge: data.senderVipBadge || '',
    badges: Array.isArray(data.badges) ? data.badges : [],
    type: data.type || 'private',
    isPrivate: true,
    recipientId: data.recipientId || undefined,
    content: data.text || data.content || '',
    text: data.text || data.content || '',
    audioDuration: data.audioDuration || undefined,
    audioUrl: data.audioUrl || undefined,
    voiceUrl: data.voiceUrl || undefined,
    mediaUrl: data.mediaUrl || undefined,
    mediaType: data.mediaType || undefined,
    stickerId: data.stickerId || undefined,
    stickerEmoji: data.stickerEmoji || undefined,
    stickerLabel: data.stickerLabel || undefined,
    stickerAnimation: data.stickerAnimation || undefined,
    stickerUrl: data.stickerUrl || undefined,
    gift: data.gift || undefined,
    replyTo: data.replyTo || undefined,
    reactions: data.reactions || {},
    userReactions: data.userReactions || {},
    reactionUsers: data.reactionUsers || {},
    hiddenFor: data.hiddenFor || {},
    expiresAt: data.expiresAt || undefined,
    createdAt: createdMs,
    timestamp: ts,
    status: data.status || 'sent'
  };
}

export function subscribeToDirectMessages(
  userId1: string,
  userId2: string,
  onMessages: (messages: Message[], meta?: { fromFirestore: boolean; fromCache: boolean }) => void,
  initialLimit: number = 100
): () => void {
  if (!userId1 || !userId2) {
    onMessages([], { fromFirestore: false, fromCache: false });
    return () => {};
  }
  const convId = getConversationId(userId1, userId2);
  const localKey = `direct_messages_${convId}`;
  const deletedStorageKey = `shat_masr_deleted_dm_msgs_${convId}`;
  const localMsgsMap = new Map<string, Message>();
  const wsMsgsMap = new Map<string, Message>();
  const rtdbMsgsMap = new Map<string, Message>();
  const fsMsgsMap = new Map<string, Message>();
  const tempIdToRealId = new Map<string, string>();
  const deletedIds = readDeletedIdsStorage(deletedStorageKey);
  let seenFsIds = new Set<string>();
  const scopeId = `dm:${convId}`;
  let disposed = false;

  const emit = (meta: { fromFirestore: boolean; fromCache: boolean } = { fromFirestore: false, fromCache: false }) => {
    if (disposed) return;
    const merged = new Map<string, Message>();
    [localMsgsMap, wsMsgsMap, rtdbMsgsMap].forEach((sourceMap) => {
      sourceMap.forEach((m, id) => {
        if (!m || !id || deletedIds.has(id)) return;
        const clientKey = m.tempId || m.clientId;
        const mappedRealId = clientKey ? tempIdToRealId.get(clientKey) : undefined;
        if (mappedRealId && mappedRealId !== id && (fsMsgsMap.has(mappedRealId) || rtdbMsgsMap.has(mappedRealId))) return;
        merged.set(id, mergeTwoMessages(merged.get(id), m));
      });
    });
    fsMsgsMap.forEach((m, id) => {
      if (!m || !id || deletedIds.has(id)) return;
      if (m.tempId && merged.has(m.tempId) && m.tempId !== id) {
        merged.delete(m.tempId);
      }
      if (m.clientId && merged.has(m.clientId) && m.clientId !== id) {
        merged.delete(m.clientId);
      }
      merged.set(id, mergeTwoMessages(merged.get(id), m));
    });

    const rawList = Array.from(merged.values())
      .filter((m) => !isMsgExpired(m, DM_MESSAGE_TTL_MS))
      .sort((a, b) => (a.createdAt || a.timestamp || 0) - (b.createdAt || b.timestamp || 0));
    const displayList = rawList.map((m) => applyCachedMessageDecryption(m, scopeId));

    try {
      const cacheable = displayList
        .filter((m) => !isEncryptedPayload(m.content) && m.content !== '🔒 جاري فك التشفير...')
        .slice(-60);
      localStorage.setItem(localKey, JSON.stringify(cacheable));
    } catch {}
    onMessages(displayList, meta);

    const needsAsyncDecrypt = rawList.some(
      (m) =>
        isEncryptedPayload(m.content) ||
        isEncryptedPayload(m.text) ||
        isEncryptedPayload(m.replyTo?.content) ||
        isEncryptedPayload(m.replyTo?.text)
    );
    if (needsAsyncDecrypt) {
      decryptMessageList(rawList, scopeId)
        .then(({ resolvedAny }) => {
          if (resolvedAny && !disposed) {
            emit(meta);
          }
        })
        .catch(() => {});
    }
  };

  try {
    const data = localStorage.getItem(localKey);
    const parsed: Message[] = data ? JSON.parse(data) : [];
    parsed.forEach((m) => {
      if (m && m.id && !isMsgExpired(m, DM_MESSAGE_TTL_MS)) localMsgsMap.set(m.id, m);
    });
  } catch {}
  emit();

  // Seed recent DMs from server REST cache for instant continuity across reconnects
  const seedDmFromRest = () => {
    if (disposed || typeof fetch !== 'function') return;
    fetchWithFirebaseAuth(`/api/direct-chats/messages/${encodeURIComponent(convId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (!disposed && res?.ok && Array.isArray(res.messages) && res.messages.length > 0) {
          let added = false;
          res.messages.forEach((m: Message) => {
            if (m?.id && !deletedIds.has(m.id) && !isMsgExpired(m, DM_MESSAGE_TTL_MS)) {
              const prev = wsMsgsMap.get(m.id);
              const merged = mergeTwoMessages(prev, m);
              wsMsgsMap.set(m.id, merged);
              added = true;
            }
          });
          if (added) emit();
        }
      })
      .catch(() => {});
  };
  seedDmFromRest();

  // 1a. Real-time Firebase RTDB listener on unified `privateMessages/{convId}` ordered by `createdAt`
  let rtdbUnsub: (() => void) | null = null;
  const parseRtdbDmSnap = (snap: any, targetMap: Map<string, Message>) => {
    const val = snap.val();
    targetMap.clear();
    if (val && typeof val === 'object') {
      Object.entries(val).forEach(([msgId, raw]: [string, any]) => {
        if (!raw || typeof raw !== 'object') return;
        const id = String(raw.id || msgId);
        if (!id || deletedIds.has(id)) return;
        const ts = resolveTimestampMs(raw.createdAt ?? raw.timestamp ?? raw.createdAtMs) ?? Date.now();
        const isRead = raw.isRead === true || raw.read === true;
        const normalized: Message = {
          ...raw,
          id,
          tempId: raw.tempId || raw.clientId || id,
          clientId: raw.clientId || raw.tempId || id,
          isPrivate: true,
          senderId: String(raw.senderId || ''),
          recipientId: String(raw.recipientId || raw.receiverId || ''),
          content: String(raw.content || raw.text || ''),
          text: String(raw.text || raw.content || ''),
          uploadProgress: undefined,
          createdAt: ts,
          timestamp: ts,
          status: isRead ? 'seen' : (raw.status || 'sent'),
        };
        if (isMsgExpired(normalized, DM_MESSAGE_TTL_MS)) return;
        if (normalized.tempId) {
          tempIdToRealId.set(normalized.tempId, id);
          localMsgsMap.delete(normalized.tempId);
        }
        if (normalized.clientId && normalized.clientId !== normalized.tempId) {
          tempIdToRealId.set(normalized.clientId, id);
          localMsgsMap.delete(normalized.clientId);
        }
        if (normalized.senderId !== userId1 && normalized.status === 'sent') {
          acknowledgePrivateMessageDelivered(convId, id).catch(() => {});
        }
        targetMap.set(id, normalized);
      });
    }
    emit();
  };

  if (rtdb) {
    try {
      const dmRtdbRef = ref(rtdb, `privateMessages/${convId}`);
      const dmRtdbQ = rtdbQuery(dmRtdbRef, orderByChild('createdAt'), limitToLast(initialLimit));
      let rtdbFallbackAttached = false;
      rtdbUnsub = onValue(
        dmRtdbQ,
        (snap) => parseRtdbDmSnap(snap, rtdbMsgsMap),
        () => {
          if (disposed || rtdbFallbackAttached) return;
          rtdbFallbackAttached = true;
          try {
            rtdbUnsub = onValue(
              dmRtdbRef,
              (snap) => parseRtdbDmSnap(snap, rtdbMsgsMap),
              () => {}
            );
          } catch {}
        }
      );
    } catch {}
  }

  // 1b. Real-time Firestore onSnapshot on `privateChats/{convId}/messages`
  let firestoreUnsub: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const msgsCol = collection(db, 'privateChats', convId, 'messages');
      const handleFsDmSnapshot = (snapshot: any, reversed: boolean) => {
        if (snapshot.metadata?.fromCache && snapshot.empty && (fsMsgsMap.size > 0 || rtdbMsgsMap.size > 0 || wsMsgsMap.size > 0)) {
          return;
        }
        const nextFsIds = new Set<string>();
        fsMsgsMap.clear();

        const orderedDocs = reversed ? [...snapshot.docs].reverse() : [...snapshot.docs];
        let oldestServerTs = Infinity;

        orderedDocs.forEach((docSnap: any) => {
          const msgItem = mapFirestoreDirectMessage(docSnap);
          if (deletedIds.has(msgItem.id)) return;
          if (isMsgExpired(msgItem, DM_MESSAGE_TTL_MS)) {
            localMsgsMap.delete(msgItem.id);
            wsMsgsMap.delete(msgItem.id);
            rtdbMsgsMap.delete(msgItem.id);
            return;
          }
          nextFsIds.add(msgItem.id);
          const itemTs = msgItem.createdAt || msgItem.timestamp || 0;
          if (itemTs > 0 && itemTs < oldestServerTs) oldestServerTs = itemTs;
          if (msgItem.tempId) {
            tempIdToRealId.set(msgItem.tempId, msgItem.id);
            localMsgsMap.delete(msgItem.tempId);
          }
          if (msgItem.clientId && msgItem.clientId !== msgItem.tempId) {
            tempIdToRealId.set(msgItem.clientId, msgItem.id);
            localMsgsMap.delete(msgItem.clientId);
          }
          if (msgItem.senderId !== userId1 && msgItem.status === 'sent') {
            acknowledgePrivateMessageDelivered(convId, msgItem.id).catch(() => {});
          }
          fsMsgsMap.set(msgItem.id, msgItem);
        });

        if (!snapshot.metadata.fromCache) {
          const nowMs = Date.now();
          seenFsIds.forEach((oldId) => {
            if (!nextFsIds.has(oldId) && snapshot.docs.length < initialLimit) {
              localMsgsMap.delete(oldId);
              wsMsgsMap.delete(oldId);
            }
          });
          Array.from(localMsgsMap.entries()).forEach(([localId, localMsg]) => {
            if (nextFsIds.has(localId)) return;
            if (wsMsgsMap.has(localId) || rtdbMsgsMap.has(localId)) return;
            if (localMsg.status === 'pending_offline' || localMsg.status === 'failed') return;
            const localTs = localMsg.createdAt || localMsg.timestamp || 0;
            if (localTs > 0 && nowMs - localTs < 20000) return;
            if (seenFsIds.has(localId) && (snapshot.docs.length < initialLimit || localTs >= oldestServerTs)) {
              localMsgsMap.delete(localId);
            }
          });
          seenFsIds = nextFsIds;
        }
        emit({ fromFirestore: true, fromCache: snapshot.metadata.fromCache });
      };

      const dmQuery = query(msgsCol, orderBy('createdAt', 'desc'), limit(initialLimit));
      let fsFallbackAttached = false;
      firestoreUnsub = onSnapshot(
        dmQuery,
        (snapshot) => handleFsDmSnapshot(snapshot, true),
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `privateChats/${convId}/messages`);
          if (disposed || fsFallbackAttached) return;
          fsFallbackAttached = true;
          try {
            firestoreUnsub = onSnapshot(
              msgsCol,
              (snapshot) => handleFsDmSnapshot(snapshot, false),
              () => {}
            );
          } catch {}
        }
      );
    } catch (e) {
      console.warn('Firestore DM onSnapshot init notice:', e);
    }
  }

  // 2. WebSocket instant incoming DM sync (covers open chat immediately)
  const ingestSocketDm = (incoming: Message, msgConvId?: string) => {
    if (!incoming || !incoming.id || deletedIds.has(incoming.id)) return;
    const rawRecip = incoming.recipientId || (incoming as any).receiverId;
    const isDirectPairMatch =
      msgConvId === convId ||
      (Boolean(msgConvId) && convIdHasUser(msgConvId!, userId1) && convIdHasUser(msgConvId!, userId2)) ||
      (incoming.senderId === userId2 && (rawRecip === userId1 || !rawRecip)) ||
      (incoming.senderId === userId1 && rawRecip === userId2);
    if (!isDirectPairMatch) return;
    const normalized: Message = {
      ...incoming,
      isPrivate: true,
      content: incoming.content || incoming.text || '',
      text: incoming.text || incoming.content || '',
      createdAt: incoming.createdAt || incoming.timestamp || Date.now(),
      timestamp: incoming.timestamp || incoming.createdAt || Date.now(),
      status: incoming.status || 'delivered'
    };
    wsMsgsMap.set(normalized.id, mergeTwoMessages(wsMsgsMap.get(normalized.id), normalized));
    if (normalized.senderId !== userId1 && normalized.status === 'sent') {
      acknowledgePrivateMessageDelivered(convId, normalized.id).catch(() => {});
    }
    emit();
  };

  const unsubConvSocket = realtimeSocket.subscribeToDirectMessages(convId, (msg, cId) => {
    ingestSocketDm(msg, cId);
  });
  const unsubGlobalDmSocket = realtimeSocket.subscribeToGlobalDirectMessages((msg, cId) => {
    ingestSocketDm(msg, cId);
  });
  const unsubReconnectDm = realtimeSocket.subscribeToReconnectSuccess(() => {
    seedDmFromRest();
  });

  // 3. WebSocket instant DM read receipt sync
  const unsubReadSocket = realtimeSocket.subscribeToDirectMessagesRead(convId, (messageIds) => {
    let changed = false;
    messageIds.forEach((id) => {
      [localMsgsMap, wsMsgsMap, rtdbMsgsMap, fsMsgsMap].forEach((map) => {
        const existing = map.get(id);
        if (existing && existing.status !== 'seen' && existing.status !== 'read') {
          map.set(id, { ...existing, status: 'seen' });
          changed = true;
        }
      });
    });
    if (changed) emit();
  });

  // 4. Cross-tab & Same-tab broadcast
  const applyDeletedDm = (targetId: string) => {
    if (!targetId) return;
    deletedIds.add(targetId);
    persistDeletedIdStorage(deletedStorageKey, targetId);
    localMsgsMap.delete(targetId);
    wsMsgsMap.delete(targetId);
    rtdbMsgsMap.delete(targetId);
    fsMsgsMap.delete(targetId);
    emit();
  };

  const handleBroadcast = (e: MessageEvent) => {
    if (
      (e.data?.type === 'DIRECT_MESSAGE_UPDATE' ||
        e.data?.type === 'DIRECT_MESSAGE_DELETED' ||
        e.data?.type === 'DIRECT_MESSAGE_READ_UPDATE') &&
      e.data.convId === convId
    ) {
      if (e.data?.type === 'DIRECT_MESSAGE_DELETED' && e.data.messageId) {
        applyDeletedDm(String(e.data.messageId));
        return;
      } else if (e.data.message?.id) {
        if (deletedIds.has(e.data.message.id)) return;
        if (e.data.message.status === 'failed') {
          wsMsgsMap.delete(e.data.message.id);
          if (e.data.message.tempId) wsMsgsMap.delete(e.data.message.tempId);
        }
        localMsgsMap.set(e.data.message.id, e.data.message);
      } else if (e.data.type === 'DIRECT_MESSAGE_READ_UPDATE' && Array.isArray(e.data.messageIds)) {
        e.data.messageIds.forEach((id: string) => {
          [localMsgsMap, wsMsgsMap, rtdbMsgsMap, fsMsgsMap].forEach((map) => {
            const existing = map.get(id);
            if (existing) map.set(id, { ...existing, status: 'seen' });
          });
        });
      }
      emit();
    }
  };
  const handleLocalSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (detail?.type === 'DIRECT_MESSAGE_DELETED' && detail?.convId === convId && detail?.messageId) {
      applyDeletedDm(String(detail.messageId));
    } else if (detail?.type === 'DIRECT_MESSAGE_UPDATE' && detail?.convId === convId && detail?.message?.id) {
      if (deletedIds.has(detail.message.id)) return;
      if (detail.message.status === 'failed') {
        wsMsgsMap.delete(detail.message.id);
        if (detail.message.tempId) wsMsgsMap.delete(detail.message.tempId);
      }
      localMsgsMap.set(detail.message.id, detail.message);
      emit();
    }
  };
  liveChatBus?.addEventListener('message', handleBroadcast);
  if (typeof window !== 'undefined') {
    window.addEventListener('shat_masr_sync_event', handleLocalSync);
  }

  return () => {
    disposed = true;
    unsubConvSocket();
    unsubGlobalDmSocket();
    unsubReconnectDm();
    unsubReadSocket();
    if (rtdbUnsub) rtdbUnsub();
    if (firestoreUnsub) firestoreUnsub();
    liveChatBus?.removeEventListener('message', handleBroadcast);
    if (typeof window !== 'undefined') {
      window.removeEventListener('shat_masr_sync_event', handleLocalSync);
    }
  };
}

export async function resetDirectChatUnreadInDB(
  currentUserId: string,
  peerId: string
): Promise<void> {
  if (!currentUserId || !peerId) return;
  const convId = getConversationId(currentUserId, peerId);

  try {
    const recentKey = `recent_direct_chats_${currentUserId}`;
    const raw = localStorage.getItem(recentKey);
    if (raw) {
      const list: any[] = JSON.parse(raw);
      const updated = list.map((c) => (c.chatId === convId || c.peerId === peerId ? { ...c, unreadCount: 0 } : c));
      localStorage.setItem(recentKey, JSON.stringify(updated));
    }
  } catch {}

  if (rtdb) {
    update(ref(rtdb, `user_direct_chats/${currentUserId}/${convId}`), {
      unreadCount: 0,
      lastMessageStatus: 'seen',
    }).catch(() => {});
    get(ref(rtdb, `privateMessages/${convId}`))
      .then((snap) => {
        const val = snap.val();
        if (!val || typeof val !== 'object') return;
        const patch: Record<string, any> = {};
        Object.entries(val).forEach(([msgId, raw]: [string, any]) => {
          if (!raw || typeof raw !== 'object') return;
          const sId = String(raw.senderId || '');
          const rId = String(raw.receiverId || raw.recipientId || '');
          const isIncoming = sId && sId !== currentUserId && (!rId || rId === currentUserId);
          if (isIncoming && (raw.isRead !== true || raw.read !== true || raw.status !== 'seen')) {
            patch[`${msgId}/isRead`] = true;
            patch[`${msgId}/read`] = true;
            patch[`${msgId}/status`] = 'seen';
          }
        });
        if (Object.keys(patch).length > 0) {
          update(ref(rtdb!, `privateMessages/${convId}`), patch).catch(() => {});
        }
      })
      .catch(() => {});
  }
  if (db) {
    updateDoc(doc(db, 'privateChats', convId), { [`unread_${currentUserId}`]: 0 }).catch(() => {});
  }

  liveChatBus?.postMessage({
    type: 'DIRECT_CHATS_UPDATED',
    convId,
    peerId,
    unreadZeroForUserId: currentUserId
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', {
      detail: { type: 'DIRECT_CHATS_UPDATED', convId, peerId, unreadZeroForUserId: currentUserId }
    }));
  }
}

export async function resetAllDirectChatsUnreadInDB(
  currentUserId: string,
  knownChatIds?: string[]
): Promise<void> {
  if (!currentUserId) return;
  const chatIdsToReset = new Set<string>(knownChatIds || []);

  try {
    const recentKey = `recent_direct_chats_${currentUserId}`;
    const raw = localStorage.getItem(recentKey);
    if (raw) {
      const list: any[] = JSON.parse(raw);
      list.forEach((c) => {
        if (c?.chatId) chatIdsToReset.add(String(c.chatId));
      });
      localStorage.setItem(recentKey, JSON.stringify(list.map((c) => ({ ...c, unreadCount: 0 }))));
    }
  } catch {}

  if (rtdb && chatIdsToReset.size > 0) {
    chatIdsToReset.forEach((chatId) => {
      update(ref(rtdb!, `user_direct_chats/${currentUserId}/${chatId}`), { unreadCount: 0 }).catch(() => {});
    });
  }
  if (db && chatIdsToReset.size > 0) {
    chatIdsToReset.forEach((chatId) => {
      updateDoc(doc(db!, 'privateChats', chatId), { [`unread_${currentUserId}`]: 0 }).catch(() => {});
    });
  }
}

const acknowledgedDeliveredDmIds = new Set<string>();
const markedReadDmIds = new Set<string>();

export async function acknowledgePrivateMessageDelivered(
  convId: string,
  messageId: string
): Promise<void> {
  if (!convId || !messageId) return;
  const dedupKey = `${convId}::${messageId}`;
  if (acknowledgedDeliveredDmIds.has(dedupKey)) return;
  acknowledgedDeliveredDmIds.add(dedupKey);
  if (acknowledgedDeliveredDmIds.size > 500) {
    const first = acknowledgedDeliveredDmIds.values().next().value;
    if (first) acknowledgedDeliveredDmIds.delete(first);
  }
  if (rtdb) {
    update(ref(rtdb, `privateMessages/${convId}/${messageId}`), { status: 'delivered' }).catch(() => {});
  }
  if (db) {
    updateDoc(doc(db, 'privateChats', convId, 'messages', messageId), { status: 'delivered' }).catch(() => {});
    updateDoc(doc(db, 'privateChats', convId), { lastMessageStatus: 'delivered' }).catch(() => {});
  }
}

export async function markDirectMessagesAsRead(
  currentUserId: string,
  peerId: string,
  messages: Message[]
): Promise<void> {
  if (!currentUserId || !peerId) return;
  const convId = getConversationId(currentUserId, peerId);
  const localKey = `direct_messages_${convId}`;

  resetDirectChatUnreadInDB(currentUserId, peerId).catch(() => {});

  const unread = (messages || []).filter(
    (m) =>
      m.senderId !== currentUserId &&
      ((m as any).isRead === false || (m.status !== 'seen' && m.status !== 'read')) &&
      !markedReadDmIds.has(`${convId}::${m.id}`)
  );
  if (unread.length === 0) return;

  const unreadIds = unread.map((m) => m.id);
  unreadIds.forEach((id) => {
    markedReadDmIds.add(`${convId}::${id}`);
    if (markedReadDmIds.size > 500) {
      const first = markedReadDmIds.values().next().value;
      if (first) markedReadDmIds.delete(first);
    }
  });

  try {
    const raw = localStorage.getItem(localKey);
    if (raw) {
      const list: Message[] = JSON.parse(raw);
      const updated = list.map((m) => (unreadIds.includes(m.id) ? { ...m, status: 'seen' as const } : m));
      localStorage.setItem(localKey, JSON.stringify(updated));
    }
  } catch {}

  realtimeSocket.sendDirectMessagesRead(convId, currentUserId, peerId, unreadIds);
  liveChatBus?.postMessage({
    type: 'DIRECT_MESSAGE_READ_UPDATE',
    convId,
    messageIds: unreadIds
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', {
      detail: { type: 'DIRECT_MESSAGE_READ_UPDATE', convId, messageIds: unreadIds }
    }));
  }

  if (rtdb) {
    unreadIds.forEach((id) => {
      update(ref(rtdb!, `privateMessages/${convId}/${id}`), { status: 'seen', isRead: true, read: true }).catch(() => {});
    });
    update(ref(rtdb, `user_direct_chats/${currentUserId}/${convId}`), {
      unreadCount: 0,
      lastMessageStatus: 'seen',
    }).catch(() => {});
  }

  if (db) {
    unreadIds.forEach((id) => {
      updateDoc(doc(db!, 'privateChats', convId, 'messages', id), { status: 'seen', read: true }).catch(() => {});
    });
    updateDoc(doc(db, 'privateChats', convId), {
      [`unread_${currentUserId}`]: 0,
      lastMessageStatus: 'seen'
    }).catch(() => {});
  }
}

export async function sendDirectMessage(
  userId1: string,
  userId2: string,
  message: Partial<Message> & { recipientName?: string; recipientAvatar?: string; recipientSessionId?: string }
): Promise<Message> {
  if (!userId1 || !userId2) {
    throw new Error('INVALID_RECIPIENT');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('OFFLINE');
  }

  // Enforce bilateral block check before sending direct messages (bounded timeout so slow reads never stall sends)
  if (db) {
    try {
      const blockRes = await Promise.race([
        Promise.all([
          getDoc(doc(db, 'users', userId1)).catch(() => null),
          getDoc(doc(db, 'users', userId2)).catch(() => null),
        ]),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1400)),
      ]);
      if (Array.isArray(blockRes)) {
        const [sSnap, rSnap] = blockRes;
        const sBlocked: string[] = Array.isArray(sSnap?.data()?.blockedUsers) ? sSnap!.data()!.blockedUsers : [];
        const rBlocked: string[] = Array.isArray(rSnap?.data()?.blockedUsers) ? rSnap!.data()!.blockedUsers : [];
        if (sBlocked.includes(userId2) || rBlocked.includes(userId1)) {
          throw new Error('BLOCKED_USER');
        }
      }
    } catch (err: any) {
      if (err?.message === 'BLOCKED_USER') throw err;
    }
  }

  const convId = getConversationId(userId1, userId2);
  const localKey = `direct_messages_${convId}`;
  const now = getServerNowMs();
  const tempId = message.tempId || message.clientId || message.id || `dm_${now}_${Math.random().toString(36).substring(2, 8)}`;
  const messageId = message.id || tempId;

  const previewText =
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
      : (message.content || message.text || 'رسالة خاصة');

  const safePlainContent = sanitizeTextPayload(message.content || message.text || previewText, 1400) || 'رسالة خاصة';
  const safePlainPreview = sanitizeTextPayload(previewText, 120) || 'رسالة خاصة';
  const safeSenderName = sanitizeTextPayload(message.senderName || 'عضو شات مصر', 120) || 'عضو شات مصر';
  const safeSenderAvatar = sanitizeSafeMediaUrl(message.senderAvatar) || '';
  const safeRecipientAvatar = sanitizeSafeMediaUrl(message.recipientAvatar) || '';
  const safeRecipientName = sanitizeTextPayload(message.recipientName || 'عضو شات مصر', 120) || 'عضو شات مصر';
  const sanitizedReplyTo = message.replyTo
    ? {
        ...message.replyTo,
        senderName: sanitizeTextPayload(message.replyTo.senderName || '', 120),
        content: sanitizeTextPayload(message.replyTo.content || message.replyTo.text || '', 400),
        text: sanitizeTextPayload(message.replyTo.text || message.replyTo.content || '', 400),
      }
    : undefined;

  const newMsg: Message = {
    id: messageId,
    tempId,
    clientId: tempId,
    senderId: sanitizeTextPayload(message.senderId || userId1, 160) || userId1,
    senderName: safeSenderName,
    senderAvatar: safeSenderAvatar,
    senderRole: message.senderRole || 'member',
    senderVipBadge: message.senderVipBadge || '',
    badges: message.badges || [],
    type: message.type || 'private',
    isPrivate: true,
    recipientId: userId2,
    content: safePlainContent,
    text: safePlainContent,
    audioDuration: message.audioDuration,
    audioUrl: sanitizeSafeMediaUrl(message.audioUrl),
    voiceUrl: sanitizeSafeMediaUrl(message.voiceUrl),
    mediaUrl: sanitizeSafeMediaUrl(message.mediaUrl),
    mediaType: message.mediaType,
    stickerId: message.stickerId,
    stickerEmoji: message.stickerEmoji,
    stickerLabel: message.stickerLabel,
    stickerAnimation: message.stickerAnimation,
    stickerUrl: sanitizeSafeMediaUrl(message.stickerUrl),
    gift: message.gift,
    replyTo: sanitizedReplyTo,
    uploadProgress: undefined,
    expiresAt: now + DM_MESSAGE_TTL_MS,
    createdAt: now,
    timestamp: now,
    status: 'sent'
  };

  const cleanMsgPayload = Object.fromEntries(
    Object.entries(newMsg).filter(([, v]) => v !== undefined)
  );

  // 1. Immediate optimistic cache + real-time WebSocket + cross-tab broadcast (0ms)
  try {
    const saved = localStorage.getItem(localKey);
    const list: Message[] = saved ? JSON.parse(saved) : [];
    if (!list.some((m) => m.id === newMsg.id || (m.tempId && m.tempId === tempId))) {
      list.push(newMsg);
      localStorage.setItem(localKey, JSON.stringify(list.slice(-60)));
    }
  } catch {}

  realtimeSocket.sendDirectMessage(convId, userId2, cleanMsgPayload as Partial<Message>, message.recipientSessionId);

  liveChatBus?.postMessage({
    type: 'DIRECT_MESSAGE_UPDATE',
    convId,
    message: newMsg
  });
  liveChatBus?.postMessage({
    type: 'DIRECT_CHATS_UPDATED'
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', {
      detail: { type: 'DIRECT_MESSAGE_UPDATE', convId, message: newMsg }
    }));
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', {
      detail: { type: 'DIRECT_CHATS_UPDATED', convId, message: newMsg }
    }));
  }

  // Encrypt direct message text & preview via AES-256-GCM before storing in RTDB & Firestore
  const scopeId = `dm:${convId}`;
  const encContent = await encryptChatText(safePlainContent, scopeId);
  const encPreview = await encryptChatText(safePlainPreview, scopeId);
  let encReplyTo = sanitizedReplyTo
    ? (JSON.parse(JSON.stringify(sanitizedReplyTo)) as typeof sanitizedReplyTo)
    : undefined;
  if (encReplyTo && (encReplyTo.content || encReplyTo.text)) {
    const encReplyText = await encryptChatText(encReplyTo.content || encReplyTo.text || '', scopeId);
    encReplyTo = {
      ...encReplyTo,
      content: encReplyText,
      text: encReplyText,
    };
  }
  const cleanEncryptedDbPayload = JSON.parse(
    JSON.stringify({
      ...newMsg,
      content: encContent.slice(0, 2500),
      text: encContent.slice(0, 2500),
      replyTo: encReplyTo,
    })
  );

  // Best-effort REST cache mirror for cold-start continuity (sends plainMessage so server & WS never clobber plaintext)
  fetchWithFirebaseAuth('/api/direct-chats/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      convId,
      message: {
        ...cleanEncryptedDbPayload,
        recipientName: safeRecipientName,
        recipientAvatar: safeRecipientAvatar,
      },
      plainMessage: {
        ...cleanMsgPayload,
        recipientName: safeRecipientName,
        recipientAvatar: safeRecipientAvatar,
      },
    }),
  }).catch(() => {});

  // 2. Write encrypted payload exclusively to RTDB `privateMessages/{convId}/{id}` + `user_direct_chats/{uid}`
  let rtdbSucceeded = false;
  let rtdbErr: any = null;
  if (rtdb) {
    const rtdbMsgPayload = {
      ...cleanEncryptedDbPayload,
      id: newMsg.id,
      chatId: convId,
      tempId,
      clientId: tempId,
      senderId: String(newMsg.senderId),
      receiverId: String(userId2),
      recipientId: String(userId2),
      text: encContent.slice(0, 4000),
      content: encContent.slice(0, 4000),
      createdAt: now,
      timestamp: now,
      isRead: false,
      read: false,
      status: 'sent',
    };
    try {
      const messageRef = ref(rtdb, `privateMessages/${convId}/${newMsg.id}`);
      const writeResult = await rtdbRunTransaction(messageRef, (current) => current === null ? rtdbMsgPayload : undefined);
      rtdbSucceeded = writeResult.committed || writeResult.snapshot.exists();
      // Count unread only when this message ID is first created; retries/duplicate transports are idempotent.
      if (writeResult.committed) {
        await rtdbRunTransaction(ref(rtdb, `user_direct_chats/${userId2}/${convId}/unreadCount`), (cur) => (Number(cur) || 0) + 1).catch(() => {});
      }
    } catch (e) {
      rtdbErr = e;
    }
    update(ref(rtdb, `user_direct_chats/${userId2}/${convId}`), {
      chatId: convId,
      peerId: userId1,
      peerName: safeSenderName,
      peerAvatar: safeSenderAvatar,
      senderName: safeSenderName,
      senderAvatar: safeSenderAvatar,
      lastMessage: encPreview,
      lastMessageId: newMsg.id,
      lastMessageStatus: 'sent',
      lastSenderId: userId1,
      lastSenderName: safeSenderName,
      lastTimestamp: now,
    }).catch(() => {});

    update(ref(rtdb, `user_direct_chats/${userId1}/${convId}`), {
      chatId: convId,
      peerId: userId2,
      peerName: safeRecipientName,
      peerAvatar: safeRecipientAvatar,
      lastMessage: encPreview,
      lastMessageId: newMsg.id,
      lastMessageStatus: 'sent',
      lastSenderId: userId1,
      lastSenderName: safeSenderName,
      lastTimestamp: now,
      unreadCount: 0,
    }).catch(() => {});
  }

  // 3. Persist encrypted payload to Firestore `privateChats/{convId}/messages/{messageId}` & parent `privateChats/{convId}`
  if (db) {
    try {
      const parentDocRef = doc(db, 'privateChats', convId);
      const msgDocRef = doc(db, 'privateChats', convId, 'messages', newMsg.id);
      await runTransaction(db, async (tx) => {
        const existingMessage = await tx.get(msgDocRef);
        if (existingMessage.exists()) return;
        tx.set(parentDocRef, {
          chatId: convId,
          participants: [userId1, userId2].sort(),
          participantDetails: {
            [userId1]: { id: userId1, name: safeSenderName, avatar: safeSenderAvatar },
            ...(message.recipientName || message.recipientAvatar
              ? { [userId2]: { id: userId2, name: safeRecipientName, avatar: safeRecipientAvatar } }
              : {})
          },
          lastMessage: encPreview.slice(0, 2000),
          lastMessageId: newMsg.id,
          lastMessageStatus: 'sent',
          lastSenderId: userId1,
          lastSenderName: safeSenderName,
          lastTimestamp: now,
          [`unread_${userId1}`]: 0,
          [`unread_${userId2}`]: increment(1),
          updatedAt: serverTimestamp()
        }, { merge: true });
        tx.set(msgDocRef, {
          ...cleanEncryptedDbPayload,
          senderId: newMsg.senderId,
          recipientId: userId2,
          receiverId: userId2,
          senderName: safeSenderName,
          text: encContent.slice(0, 2500),
          content: encContent.slice(0, 2500),
          read: false,
          chatId: convId,
          createdAtMs: now,
          createdAt: serverTimestamp()
        });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `privateChats/${convId}/messages/${newMsg.id}`);
      if (!rtdbSucceeded) {
        const failedMsg: Message = { ...newMsg, status: 'failed' };
        try {
          const saved = localStorage.getItem(localKey);
          const list: Message[] = saved ? JSON.parse(saved) : [];
          const idx = list.findIndex((m) => m.id === newMsg.id || (m.tempId && m.tempId === tempId));
          if (idx >= 0) {
            list[idx] = { ...list[idx], status: 'failed' };
          } else {
            list.push(failedMsg);
          }
          localStorage.setItem(localKey, JSON.stringify(list.slice(-60)));
        } catch {}
        liveChatBus?.postMessage({
          type: 'DIRECT_MESSAGE_UPDATE',
          convId,
          message: failedMsg
        });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('shat_masr_sync_event', {
            detail: { type: 'DIRECT_MESSAGE_UPDATE', convId, message: failedMsg }
          }));
        }
        throw err;
      }
    }
  } else if (!rtdbSucceeded) {
    throw rtdbErr || new Error('تعذر حفظ الرسالة الخاصة في قاعدة البيانات');
  }

  return newMsg;
}

export interface UnreadMessageRecord {
  senderId: string;
  senderName: string;
  senderAvatar: string;
  count: number;
  lastMessage: string;
  lastMessageId?: string;
  lastSenderId?: string;
  lastTimestamp: number;
}

type PrivateChatsSnapshotListener = (docs: QueryDocumentSnapshot<DocumentData>[], fromCache: boolean) => void;
const sharedPrivateChatsPools = new Map<
  string,
  {
    listeners: Set<PrivateChatsSnapshotListener>;
    lastDocs: QueryDocumentSnapshot<DocumentData>[] | null;
    lastFromCache: boolean;
    unsub: (() => void) | null;
  }
>();

function subscribeSharedPrivateChats(
  currentUserId: string,
  listener: PrivateChatsSnapshotListener
): () => void {
  if (!currentUserId || !db || isFirestoreQuotaExceeded) return () => {};
  let pool = sharedPrivateChatsPools.get(currentUserId);
  if (!pool) {
    pool = { listeners: new Set(), lastDocs: null, lastFromCache: true, unsub: null };
    sharedPrivateChatsPools.set(currentUserId, pool);
    try {
      pool.unsub = onSnapshot(
        query(collection(db, 'privateChats'), where('participants', 'array-contains', currentUserId), limit(40)),
        (snap) => {
          const activePool = sharedPrivateChatsPools.get(currentUserId);
          if (!activePool) return;
          const isFromCache = Boolean(snap.metadata?.fromCache);
          if (isFromCache && snap.empty && activePool.lastDocs && activePool.lastDocs.length > 0 && !activePool.lastFromCache) {
            return;
          }
          activePool.lastDocs = snap.docs;
          activePool.lastFromCache = isFromCache;
          activePool.listeners.forEach((cb) => {
            try {
              cb(snap.docs, isFromCache);
            } catch {}
          });
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'privateChats')
      );
    } catch {}
  }
  pool.listeners.add(listener);
  if (pool.lastDocs) {
    try {
      listener(pool.lastDocs, pool.lastFromCache);
    } catch {}
  }
  return () => {
    const activePool = sharedPrivateChatsPools.get(currentUserId);
    if (!activePool) return;
    activePool.listeners.delete(listener);
    if (activePool.listeners.size === 0) {
      if (activePool.unsub) activePool.unsub();
      sharedPrivateChatsPools.delete(currentUserId);
    }
  };
}

type RtdbPrivateMessagesRootListener = (rootVal: Record<string, Record<string, any>> | null) => void;
const sharedRtdbPrivateMessagesPool: {
  listeners: Set<RtdbPrivateMessagesRootListener>;
  lastVal: Record<string, Record<string, any>> | null | undefined;
  unsub: (() => void) | null;
} = {
  listeners: new Set(),
  lastVal: undefined,
  unsub: null,
};

function subscribeSharedRtdbPrivateMessages(listener: RtdbPrivateMessagesRootListener): () => void {
  if (!rtdb) return () => {};
  sharedRtdbPrivateMessagesPool.listeners.add(listener);
  if (!sharedRtdbPrivateMessagesPool.unsub) {
    try {
      sharedRtdbPrivateMessagesPool.unsub = onValue(
        ref(rtdb, 'privateMessages'),
        (snap) => {
          const val = snap.val();
          const normalized = val && typeof val === 'object' ? (val as Record<string, Record<string, any>>) : null;
          sharedRtdbPrivateMessagesPool.lastVal = normalized;
          sharedRtdbPrivateMessagesPool.listeners.forEach((cb) => {
            try {
              cb(normalized);
            } catch {}
          });
        },
        () => {}
      );
    } catch {}
  } else if (sharedRtdbPrivateMessagesPool.lastVal !== undefined) {
    try {
      listener(sharedRtdbPrivateMessagesPool.lastVal);
    } catch {}
  }
  return () => {
    sharedRtdbPrivateMessagesPool.listeners.delete(listener);
    if (sharedRtdbPrivateMessagesPool.listeners.size === 0 && sharedRtdbPrivateMessagesPool.unsub) {
      sharedRtdbPrivateMessagesPool.unsub();
      sharedRtdbPrivateMessagesPool.unsub = null;
      sharedRtdbPrivateMessagesPool.lastVal = undefined;
    }
  };
}

export interface RtdbNewPrivateMessageEvent {
  id: string;
  convId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  receiverId: string;
  content: string;
  text: string;
  type?: string;
  gift?: any;
  timestamp: number;
  isRead: false;
}

export function subscribeToRtdbNewPrivateMessages(
  currentUserId: string,
  onNewMessages: (messages: RtdbNewPrivateMessageEvent[]) => void
): () => void {
  if (!currentUserId || !rtdb) return () => {};
  let baselineCaptured = false;
  const preSessionKeys = new Set<string>();
  const notifiedKeys = new Set<string>();

  return subscribeSharedRtdbPrivateMessages((rootVal) => {
    if (!rootVal) {
      baselineCaptured = true;
      return;
    }
    const newlyArrived: RtdbNewPrivateMessageEvent[] = [];
    Object.entries(rootVal).forEach(([convId, convMsgs]) => {
      if (!convMsgs || typeof convMsgs !== 'object') return;
      Object.entries(convMsgs).forEach(([msgId, raw]: [string, any]) => {
        if (!raw || typeof raw !== 'object') return;
        const resolvedId = String(raw.id || msgId);
        const key = `${convId}::${resolvedId}`;
        if (!baselineCaptured) {
          preSessionKeys.add(key);
          return;
        }
        if (preSessionKeys.has(key) || notifiedKeys.has(key)) return;
        const senderId = String(raw.senderId || '').trim();
        const receiverId = String(raw.receiverId || raw.recipientId || '').trim();
        const isForMe = receiverId === currentUserId || (!receiverId && convIdHasUser(convId, currentUserId));
        if (!senderId || senderId === currentUserId || !isForMe) return;
        if (raw.isRead !== false) return;
        notifiedKeys.add(key);
        const ts = resolveTimestampMs(raw.createdAt ?? raw.timestamp ?? raw.createdAtMs) ?? Date.now();
        newlyArrived.push({
          id: resolvedId,
          convId: getConversationId(currentUserId, senderId),
          senderId,
          senderName: String(raw.senderName || 'عضو شات مصر'),
          senderAvatar: String(raw.senderAvatar || ''),
          receiverId: receiverId || currentUserId,
          content: String(raw.content || raw.text || ''),
          text: String(raw.text || raw.content || ''),
          type: raw.type,
          gift: raw.gift,
          timestamp: ts,
          isRead: false,
        });
      });
    });
    if (!baselineCaptured) {
      baselineCaptured = true;
      return;
    }
    if (newlyArrived.length > 0) {
      newlyArrived.sort((a, b) => a.timestamp - b.timestamp);
      onNewMessages(newlyArrived);
    }
  });
}

export function subscribeToUnreadMessagesCount(
  currentUserId: string,
  onUpdate: (records: UnreadMessageRecord[]) => void
): () => void {
  if (!currentUserId || (!db && !rtdb)) {
    onUpdate([]);
    return () => {};
  }

  let hasServerSnapshot = false;
  const fsRecordsBySender = new Map<string, UnreadMessageRecord>();
  const fsAllChatsByConv = new Map<string, { unreadCount: number; lastMessageId?: string; lastTimestamp: number }>();
  const rtdbRecordsBySender = new Map<string, UnreadMessageRecord>();
  const rtdbDirectConvRecords = new Map<string, UnreadMessageRecord>();
  const socketRecordsBySender = new Map<string, UnreadMessageRecord>();
  const perConvRtdbUnsubs = new Map<string, () => void>();
  let disposed = false;

  const emitCombined = () => {
    if (disposed) return;
    const combined = new Map<string, UnreadMessageRecord>();
    fsRecordsBySender.forEach((rec, senderId) => {
      combined.set(senderId, rec);
    });
    rtdbRecordsBySender.forEach((rtdbRec, senderId) => {
      const convId = getConversationId(currentUserId, senderId);
      const fsChat = fsAllChatsByConv.get(convId);
      const existingFs = combined.get(senderId);
      if (existingFs) {
        if (rtdbRec.lastTimestamp > existingFs.lastTimestamp || rtdbRec.count > existingFs.count) {
          combined.set(senderId, {
            ...existingFs,
            ...rtdbRec,
            count: Math.max(existingFs.count, rtdbRec.count),
          });
        }
      } else if (
        !fsChat ||
        (rtdbRec.lastMessageId && fsChat.lastMessageId !== rtdbRec.lastMessageId) ||
        rtdbRec.lastTimestamp > fsChat.lastTimestamp - 2000
      ) {
        combined.set(senderId, rtdbRec);
      }
    });
    rtdbDirectConvRecords.forEach((msgRec, senderId) => {
      const convId = getConversationId(currentUserId, senderId);
      const fsChat = fsAllChatsByConv.get(convId);
      const existing = combined.get(senderId);
      if (existing) {
        if (msgRec.lastTimestamp >= existing.lastTimestamp || msgRec.count > existing.count) {
          combined.set(senderId, {
            ...existing,
            ...msgRec,
            count: Math.max(existing.count, msgRec.count),
          });
        }
      } else if (
        msgRec.count > 0 &&
        !(fsChat && fsChat.unreadCount === 0 && msgRec.lastMessageId && fsChat.lastMessageId === msgRec.lastMessageId)
      ) {
        combined.set(senderId, msgRec);
      }
    });
    socketRecordsBySender.forEach((sockRec, senderId) => {
      const convId = getConversationId(currentUserId, senderId);
      const fsChat = fsAllChatsByConv.get(convId);
      const existing = combined.get(senderId);
      if (existing) {
        if (sockRec.lastTimestamp > existing.lastTimestamp) {
          combined.set(senderId, {
            ...existing,
            ...sockRec,
            count: Math.max(existing.count, sockRec.count),
          });
        }
      } else if (!fsChat || (sockRec.lastMessageId && fsChat.lastMessageId !== sockRec.lastMessageId) || sockRec.lastTimestamp > fsChat.lastTimestamp - 1000) {
        combined.set(senderId, sockRec);
      }
    });

    const pendingDecrypts: Promise<void>[] = [];
    const list = Array.from(combined.values())
      .map((rec) => {
        if (!isEncryptedPayload(rec.lastMessage)) return rec;
        const scopeId = `dm:${getConversationId(currentUserId, rec.senderId)}`;
        const cached = tryDecryptChatTextSync(rec.lastMessage, scopeId);
        if (cached) {
          return { ...rec, lastMessage: cached };
        }
        const rawEnc = rec.lastMessage;
        pendingDecrypts.push(
          decryptChatText(rawEnc, scopeId).then((plain) => {
            if (plain !== rawEnc && !disposed) {
              emitCombined();
            }
          })
        );
        return { ...rec, lastMessage: '🔒 رسالة خاصة مشفرة' };
      })
      .sort((a, b) => b.lastTimestamp - a.lastTimestamp);

    onUpdate(list);
    if (pendingDecrypts.length > 0) {
      Promise.all(pendingDecrypts).catch(() => {});
    }
  };

  const applyRtdbConvMsgs = (convId: string, val: Record<string, any> | null): string | null => {
    if (!val || typeof val !== 'object') return null;
    let unreadCount = 0;
    let latestRaw: any = null;
    let latestMsgId = '';
    let latestTs = -1;
    let detectedSenderId = '';

    Object.entries(val).forEach(([msgId, raw]: [string, any]) => {
      if (!raw || typeof raw !== 'object') return;
      const senderId = String(raw.senderId || '').trim();
      const receiverId = String(raw.receiverId || raw.recipientId || '').trim();
      const isIncoming =
        senderId &&
        senderId !== currentUserId &&
        (receiverId === currentUserId || (!receiverId && convIdHasUser(convId, currentUserId)));
      if (!isIncoming) return;
      const isUnread = raw.isRead === false || (raw.isRead === undefined && raw.read !== true && raw.status !== 'seen' && raw.status !== 'read');
      if (!isUnread) return;
      unreadCount += 1;
      detectedSenderId = senderId;
      const ts = resolveTimestampMs(raw.timestamp ?? raw.createdAt ?? raw.createdAtMs) ?? Date.now();
      if (ts >= latestTs) {
        latestTs = ts;
        latestRaw = raw;
        latestMsgId = String(raw.id || msgId);
      }
      if (raw.status === 'sent') {
        acknowledgePrivateMessageDelivered(convId, String(raw.id || msgId)).catch(() => {});
      }
    });

    if (unreadCount <= 0 || !detectedSenderId || !latestRaw) {
      const peerId = extractPeerIdFromConvId(convId, currentUserId);
      if (peerId) rtdbDirectConvRecords.delete(peerId);
      return null;
    }

    const prev = rtdbDirectConvRecords.get(detectedSenderId);
    rtdbDirectConvRecords.set(detectedSenderId, {
      senderId: detectedSenderId,
      senderName: latestRaw.senderName || prev?.senderName || 'عضو شات مصر',
      senderAvatar: latestRaw.senderAvatar || prev?.senderAvatar || '',
      count: unreadCount,
      lastMessage: String(latestRaw.content || latestRaw.text || 'رسالة خاصة'),
      lastMessageId: latestMsgId,
      lastSenderId: detectedSenderId,
      lastTimestamp: latestTs > 0 ? latestTs : Date.now(),
    });
    return detectedSenderId;
  };

  const ensureRtdbConvWatcher = (rawConvId: string) => {
    if (!rtdb || disposed || !rawConvId) return;
    const parsedPeerId = extractPeerIdFromConvId(rawConvId, currentUserId);
    const convId = parsedPeerId ? getConversationId(currentUserId, parsedPeerId) : rawConvId;
    if (perConvRtdbUnsubs.has(convId)) return;
    if (perConvRtdbUnsubs.size >= 40) return;
    try {
      const convRef = ref(rtdb, `privateMessages/${convId}`);
      const unsub = onValue(
        convRef,
        (snap) => {
          applyRtdbConvMsgs(convId, snap.val());
          emitCombined();
        },
        () => {}
      );
      perConvRtdbUnsubs.set(convId, unsub);
    } catch {}
  };

  const unsubSharedRtdbPrivate = subscribeSharedRtdbPrivateMessages((rootVal) => {
    rtdbDirectConvRecords.clear();
    if (rootVal) {
      Object.entries(rootVal).forEach(([convId, convMsgs]) => {
        if (!convMsgs || typeof convMsgs !== 'object') return;
        const involvesMe =
          convIdHasUser(convId, currentUserId) ||
          Object.values(convMsgs).some(
            (m: any) => m && typeof m === 'object' && (m.receiverId === currentUserId || m.recipientId === currentUserId)
          );
        if (!involvesMe) return;
        applyRtdbConvMsgs(convId, convMsgs);
      });
    }
    emitCombined();
  });

  try {
    const rawRecents = localStorage.getItem(`recent_direct_chats_${currentUserId}`);
    if (rawRecents) {
      const parsed = JSON.parse(rawRecents);
      if (Array.isArray(parsed)) {
        parsed.slice(0, 25).forEach((c: any) => {
          const pid = String(c?.peerId || '').trim();
          if (pid && pid !== currentUserId && pid !== 'usr' && pid !== 'null') {
            ensureRtdbConvWatcher(getConversationId(currentUserId, pid));
          } else if (c?.chatId) {
            ensureRtdbConvWatcher(String(c.chatId));
          }
        });
      }
    }
  } catch {}

  const unsubFriendsWatchers = subscribeToFriendsList(currentUserId, (friends) => {
    friends.slice(0, 25).forEach((f) => {
      const fid = f.friendId || f.id;
      if (fid && fid !== currentUserId) {
        ensureRtdbConvWatcher(getConversationId(currentUserId, fid));
      }
    });
  });

  let unsubPrivate: (() => void) | null = null;
  if (db) {
    unsubPrivate = subscribeSharedPrivateChats(currentUserId, (docs, fromCache) => {
      if (fromCache && docs.length === 0 && hasServerSnapshot) {
        return;
      }
      if (!fromCache) {
        hasServerSnapshot = true;
      }
      fsRecordsBySender.clear();
      fsAllChatsByConv.clear();
      docs.forEach((docSnap: QueryDocumentSnapshot<DocumentData>) => {
        const data = docSnap.data({ serverTimestamps: 'estimate' }) || {};
        const participants: string[] = Array.isArray(data.participants)
          ? data.participants
          : [];
        const peerId =
          participants.find((id) => typeof id === 'string' && id.trim() && id !== currentUserId) ||
          extractPeerIdFromConvId(docSnap.id, currentUserId);
        if (!peerId || peerId === currentUserId) return;
        const canonConvId = getConversationId(currentUserId, peerId);
        ensureRtdbConvWatcher(canonConvId);

        if (data.lastSenderId && data.lastSenderId !== currentUserId) {
          if (data.lastMessageStatus === 'sent' && data.lastMessageId) {
            acknowledgePrivateMessageDelivered(canonConvId, String(data.lastMessageId)).catch(() => {});
          }
        }

        const count = Math.max(0, Number(data[`unread_${currentUserId}`]) || 0);
        const ts =
          resolveTimestampMs(data.updatedAt) ??
          resolveTimestampMs(data.lastTimestamp) ??
          Date.now();
        fsAllChatsByConv.set(canonConvId, {
          unreadCount: count,
          lastMessageId: data.lastMessageId,
          lastTimestamp: ts,
        });
        if (count <= 0 || data.lastSenderId === currentUserId) return;

        const peerMeta = data.participantDetails?.[peerId] || {};
        fsRecordsBySender.set(peerId, {
          senderId: peerId,
          senderName: peerMeta.name || data.lastSenderName || 'عضو شات مصر',
          senderAvatar: peerMeta.avatar || '',
          count,
          lastMessage: data.lastMessage || 'رسالة خاصة',
          lastMessageId: data.lastMessageId,
          lastSenderId: data.lastSenderId,
          lastTimestamp: ts
        });
      });
      emitCombined();
    });
  }

  let unsubRtdbChats: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdbChats = onValue(
        ref(rtdb, `user_direct_chats/${currentUserId}`),
        (snap) => {
          rtdbRecordsBySender.clear();
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([convId, data]: [string, any]) => {
              if (!data || typeof data !== 'object') return;
              const rawPeer = String(data.peerId || '').trim();
              const peerId =
                (rawPeer && rawPeer !== 'usr' && rawPeer !== 'null' && rawPeer !== currentUserId ? rawPeer : '') ||
                extractPeerIdFromConvId(convId, currentUserId);
              if (!peerId || peerId === currentUserId) return;
              const canonConvId = getConversationId(currentUserId, peerId);
              ensureRtdbConvWatcher(canonConvId);
              if (data.lastSenderId && data.lastSenderId !== currentUserId && data.lastMessageStatus === 'sent' && data.lastMessageId) {
                acknowledgePrivateMessageDelivered(canonConvId, String(data.lastMessageId)).catch(() => {});
              }
              const count = Math.max(0, Number(data.unreadCount) || 0);
              if (count <= 0 || data.lastSenderId === currentUserId) return;
              rtdbRecordsBySender.set(peerId, {
                senderId: peerId,
                senderName: data.peerName || data.senderName || data.lastSenderName || 'عضو شات مصر',
                senderAvatar: data.peerAvatar || data.senderAvatar || '',
                count,
                lastMessage: data.lastMessage || 'رسالة خاصة',
                lastMessageId: data.lastMessageId,
                lastSenderId: data.lastSenderId,
                lastTimestamp: Number(data.lastTimestamp) || Date.now(),
              });
            });
          }
          emitCombined();
        },
        () => {}
      );
    } catch {}
  }

  const unsubSocketDm = realtimeSocket.subscribeToGlobalDirectMessages((msg, convId) => {
    if (!msg || !msg.senderId || msg.senderId === currentUserId) return;
    const rawRecip = msg.recipientId || (msg as any).receiverId;
    const isForMe =
      rawRecip === currentUserId ||
      (convId && convIdHasUser(convId, currentUserId));
    if (!isForMe) return;
    const canonConvId = getConversationId(currentUserId, msg.senderId);
    ensureRtdbConvWatcher(canonConvId);
    const prev = socketRecordsBySender.get(msg.senderId);
    if (prev?.lastMessageId === msg.id) return;
    socketRecordsBySender.set(msg.senderId, {
      senderId: msg.senderId,
      senderName: msg.senderName || 'عضو شات مصر',
      senderAvatar: msg.senderAvatar || '',
      count: (prev?.count || 0) + 1,
      lastMessage: msg.content || msg.text || 'رسالة خاصة',
      lastMessageId: msg.id,
      lastSenderId: msg.senderId,
      lastTimestamp: msg.timestamp || msg.createdAt || Date.now(),
    });
    emitCombined();
  });

  const clearUnreadForConv = (convId?: string, zeroUserId?: string, explicitPeerId?: string) => {
    if (zeroUserId !== currentUserId) return;
    const peerId = explicitPeerId || (convId ? extractPeerIdFromConvId(convId, currentUserId) : '');
    if (peerId) {
      socketRecordsBySender.delete(peerId);
      rtdbRecordsBySender.delete(peerId);
      rtdbDirectConvRecords.delete(peerId);
      fsRecordsBySender.delete(peerId);
      emitCombined();
    }
  };

  const handleUnreadBus = (e: MessageEvent) => {
    if (e.data?.type === 'DIRECT_CHATS_UPDATED') {
      clearUnreadForConv(e.data?.convId, e.data?.unreadZeroForUserId, e.data?.peerId);
    }
  };
  const handleUnreadWin = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (detail?.type === 'DIRECT_CHATS_UPDATED') {
      clearUnreadForConv(detail?.convId, detail?.unreadZeroForUserId, detail?.peerId);
    }
  };
  liveChatBus?.addEventListener('message', handleUnreadBus);
  if (typeof window !== 'undefined') {
    window.addEventListener('shat_masr_sync_event', handleUnreadWin);
  }

  return () => {
    disposed = true;
    unsubSharedRtdbPrivate();
    if (unsubPrivate) unsubPrivate();
    if (unsubRtdbChats) unsubRtdbChats();
    unsubFriendsWatchers();
    perConvRtdbUnsubs.forEach((unsub) => unsub());
    perConvRtdbUnsubs.clear();
    unsubSocketDm();
    liveChatBus?.removeEventListener('message', handleUnreadBus);
    if (typeof window !== 'undefined') {
      window.removeEventListener('shat_masr_sync_event', handleUnreadWin);
    }
  };
}

export function subscribeToUserRecentDirectChats(
  currentUserId: string,
  onChats: (chats: any[]) => void
): () => void {
  if (!currentUserId) {
    onChats([]);
    return () => {};
  }
  const localKey = `recent_direct_chats_${currentUserId}`;
  const localMap = new Map<string, any>();
  const socketMap = new Map<string, any>();
  const rtdbMap = new Map<string, any>();
  const rtdbMsgMap = new Map<string, any>();
  const privateFsMap = new Map<string, any>();
  const perConvRtdbUnsubs = new Map<string, () => void>();
  let disposed = false;

  const isValidPeerId = (pid?: string | null) => {
    const clean = String(pid || '').trim();
    return Boolean(clean && clean !== 'null' && clean !== 'undefined' && clean !== 'usr' && clean !== currentUserId);
  };

  const emit = () => {
    if (disposed) return;
    const mergedByPeer = new Map<string, any>();
    [localMap, socketMap, rtdbMap, rtdbMsgMap, privateFsMap].forEach((source) => {
      source.forEach((chat) => {
        if (!chat || !isValidPeerId(chat.peerId)) return;
        const peerId = String(chat.peerId).trim();
        const canonChatId = getConversationId(currentUserId, peerId);
        const prev = mergedByPeer.get(peerId);
        const fsEntry = privateFsMap.get(canonChatId);
        const isAuthoritativeFs = source === privateFsMap;
        if (!prev || isAuthoritativeFs || (chat.lastTimestamp || 0) >= (prev.lastTimestamp || 0)) {
          let nextUnread = Number(chat.unreadCount) || 0;
          if (fsEntry && isAuthoritativeFs) {
            const wsEntry = socketMap.get(canonChatId);
            const rtEntry = rtdbMap.get(canonChatId);
            const rtMsgEntry = rtdbMsgMap.get(canonChatId);
            const fresherRemote = [wsEntry, rtEntry, rtMsgEntry].find(
              (cand) =>
                cand &&
                cand.lastSenderId !== currentUserId &&
                (cand.unreadCount || 0) > 0 &&
                (!cand.lastMessageId ||
                  cand.lastMessageId !== fsEntry.lastMessageId ||
                  (cand === rtMsgEntry && fsEntry.unreadCount === 0)) &&
                (cand.lastTimestamp || 0) > (fsEntry.lastTimestamp || 0) - 2000
            );
            if (fresherRemote) {
              nextUnread = Math.max(nextUnread, Number(fresherRemote.unreadCount) || 0);
            }
          } else if (prev) {
            nextUnread = Math.max(nextUnread, Number(prev.unreadCount) || 0);
          }
          mergedByPeer.set(peerId, {
            ...prev,
            ...chat,
            chatId: canonChatId,
            peerId,
            unreadCount: nextUnread
          });
        }
      });
    });

    const pendingDecrypts: Promise<void>[] = [];
    const list = Array.from(mergedByPeer.values())
      .map((c: any) => {
        if (!isEncryptedPayload(c.lastMessage)) return c;
        const scopeId = `dm:${c.chatId}`;
        const cached = tryDecryptChatTextSync(c.lastMessage, scopeId);
        if (cached) {
          return { ...c, lastMessage: cached };
        }
        const rawEnc = c.lastMessage;
        pendingDecrypts.push(
          decryptChatText(rawEnc, scopeId).then((plain) => {
            if (plain !== rawEnc && !disposed) {
              emit();
            }
          })
        );
        return { ...c, lastMessage: '🔒 رسالة خاصة مشفرة' };
      })
      .sort((a: any, b: any) => (b.lastTimestamp || 0) - (a.lastTimestamp || 0));

    try {
      const cacheable = list.filter((c: any) => c.lastMessage !== '🔒 رسالة خاصة مشفرة');
      localStorage.setItem(localKey, JSON.stringify(cacheable));
    } catch {}
    onChats(list);
    if (pendingDecrypts.length > 0) {
      Promise.all(pendingDecrypts).catch(() => {});
    }
  };

  const ingestRecentRtdbConv = (rawConvId: string, val: Record<string, any> | null) => {
    if (!val || typeof val !== 'object') return;
    const entries = Object.entries(val).sort(([, a]: [string, any], [, b]: [string, any]) => {
      const tsA = resolveTimestampMs(a?.timestamp ?? a?.createdAt ?? a?.createdAtMs) ?? 0;
      const tsB = resolveTimestampMs(b?.timestamp ?? b?.createdAt ?? b?.createdAtMs) ?? 0;
      return tsA - tsB;
    });
    if (entries.length === 0) return;
    let unreadFromPeerCount = 0;
    entries.forEach(([, m]: [string, any]) => {
      if (!m || typeof m !== 'object') return;
      const sId = String(m.senderId || '');
      const rId = String(m.receiverId || m.recipientId || '');
      const isUnread = m.isRead === false || (m.isRead === undefined && m.read !== true && m.status !== 'seen' && m.status !== 'read');
      if (sId && sId !== currentUserId && (!rId || rId === currentUserId) && isUnread) {
        unreadFromPeerCount += 1;
      }
    });
    const [msgId, raw]: [string, any] = entries[entries.length - 1];
    if (!raw || typeof raw !== 'object') return;
    const rawSender = String(raw.senderId || '').trim();
    const rawRecip = String(raw.recipientId || raw.receiverId || '').trim();
    const peerFromMsg = rawSender && rawSender !== currentUserId ? rawSender : (rawRecip && rawRecip !== currentUserId ? rawRecip : '');
    const peerId = peerFromMsg || extractPeerIdFromConvId(rawConvId, currentUserId);
    if (!isValidPeerId(peerId)) return;
    const canonConvId = getConversationId(currentUserId, peerId);
    const isFromPeer = raw.senderId && raw.senderId !== currentUserId;
    const ts = resolveTimestampMs(raw.timestamp ?? raw.createdAt ?? raw.createdAtMs) ?? Date.now();
    const prev = rtdbMsgMap.get(canonConvId);
    rtdbMsgMap.set(canonConvId, {
      chatId: canonConvId,
      peerId,
      peerName: (isFromPeer ? raw.senderName : raw.recipientName) || prev?.peerName || 'عضو شات مصر',
      peerAvatar: (isFromPeer ? raw.senderAvatar : raw.recipientAvatar) || prev?.peerAvatar || '',
      lastMessage: String(raw.content || raw.text || 'رسالة خاصة'),
      lastMessageId: String(raw.id || msgId),
      lastSenderId: raw.senderId,
      lastSenderName: raw.senderName,
      lastTimestamp: ts,
      unreadCount: unreadFromPeerCount,
    });
  };

  const ensureRecentRtdbWatcher = (rawConvId: string) => {
    if (!rtdb || disposed || !rawConvId) return;
    const parsedPeer = extractPeerIdFromConvId(rawConvId, currentUserId);
    const convId = parsedPeer ? getConversationId(currentUserId, parsedPeer) : rawConvId;
    if (perConvRtdbUnsubs.has(convId)) return;
    if (perConvRtdbUnsubs.size >= 40) return;
    try {
      const convRef = ref(rtdb, `privateMessages/${convId}`);
      const unsub = onValue(
        convRef,
        (snap) => {
          ingestRecentRtdbConv(convId, snap.val());
          emit();
        },
        () => {}
      );
      perConvRtdbUnsubs.set(convId, unsub);
    } catch {}
  };

  const unsubSharedRtdbRecent = subscribeSharedRtdbPrivateMessages((rootVal) => {
    if (rootVal) {
      Object.entries(rootVal).forEach(([convId, convMsgs]) => {
        if (!convMsgs || typeof convMsgs !== 'object') return;
        const involvesMe =
          convIdHasUser(convId, currentUserId) ||
          Object.values(convMsgs).some(
            (m: any) =>
              m &&
              typeof m === 'object' &&
              (m.receiverId === currentUserId || m.recipientId === currentUserId || m.senderId === currentUserId)
          );
        if (!involvesMe) return;
        ingestRecentRtdbConv(convId, convMsgs);
      });
      emit();
    }
  });

  try {
    const raw = localStorage.getItem(localKey);
    const parsed = raw ? JSON.parse(raw) : [];
    parsed.forEach((c: any) => {
      if (c && isValidPeerId(c.peerId)) {
        const canonId = getConversationId(currentUserId, String(c.peerId));
        localMap.set(canonId, { ...c, chatId: canonId });
        ensureRecentRtdbWatcher(canonId);
      }
    });
  } catch {}
  emit();

  const unsubFriendsRecent = subscribeToFriendsList(currentUserId, (friends) => {
    friends.slice(0, 25).forEach((f) => {
      const fid = f.friendId || f.id;
      if (fid && fid !== currentUserId) {
        ensureRecentRtdbWatcher(getConversationId(currentUserId, fid));
      }
    });
  });

  // Seed recent threads from Express REST store so private inbox loads even during cold start or quota backoff
  fetchWithFirebaseAuth(`/api/direct-chats/user/${encodeURIComponent(currentUserId)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((res) => {
      if (res?.ok && Array.isArray(res.chats) && res.chats.length > 0) {
        res.chats.forEach((c: any) => {
          if (c && isValidPeerId(c.peerId)) {
            const canonId = getConversationId(currentUserId, String(c.peerId));
            if (!privateFsMap.has(canonId)) {
              ensureRecentRtdbWatcher(canonId);
              socketMap.set(canonId, { ...c, chatId: canonId, ...socketMap.get(canonId) });
            }
          }
        });
        emit();
      }
    })
    .catch(() => {});

  const unsubFirestore = subscribeSharedPrivateChats(currentUserId, (docs, fromCache) => {
    if (fromCache && docs.length === 0 && privateFsMap.size > 0) {
      return;
    }
    privateFsMap.clear();
    docs.forEach((docSnap: QueryDocumentSnapshot<DocumentData>) => {
      const data = docSnap.data({ serverTimestamps: 'estimate' }) || {};
      const rawParticipants: any[] = Array.isArray(data.participants)
        ? data.participants
        : [];
      const peerId =
        rawParticipants.find((id) => typeof id === 'string' && id.trim() && id !== currentUserId) ||
        extractPeerIdFromConvId(docSnap.id, currentUserId);
      if (!isValidPeerId(peerId)) return;
      const canonId = getConversationId(currentUserId, peerId);
      ensureRecentRtdbWatcher(canonId);
      const peerMeta = data.participantDetails?.[peerId] || {};
      const ts =
        resolveTimestampMs(data.updatedAt) ??
        resolveTimestampMs(data.lastTimestamp) ??
        Date.now();
      const fsUnread = Math.max(0, Number(data[`unread_${currentUserId}`]) || 0);
      privateFsMap.set(canonId, {
        chatId: canonId,
        peerId,
        peerName: peerMeta.name || (data.lastSenderId === peerId ? data.lastSenderName : '') || 'عضو شات مصر',
        peerAvatar: peerMeta.avatar || '',
        lastMessage: data.lastMessage || 'رسالة خاصة',
        lastMessageId: data.lastMessageId,
        lastSenderId: data.lastSenderId,
        lastSenderName: data.lastSenderName,
        lastTimestamp: ts,
        unreadCount: fsUnread
      });
      if (!fromCache) {
        localMap.delete(canonId);
        localMap.delete(docSnap.id);
      }
    });
    emit();
  });

  let unsubRtdbRecent: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdbRecent = onValue(
        ref(rtdb, `user_direct_chats/${currentUserId}`),
        (snap) => {
          rtdbMap.clear();
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([convId, data]: [string, any]) => {
              if (!data || typeof data !== 'object') return;
              const rawPeer = String(data.peerId || '').trim();
              const peerId =
                (isValidPeerId(rawPeer) ? rawPeer : '') ||
                extractPeerIdFromConvId(convId, currentUserId);
              if (!isValidPeerId(peerId)) return;
              const canonId = getConversationId(currentUserId, peerId);
              ensureRecentRtdbWatcher(canonId);
              rtdbMap.set(canonId, {
                chatId: canonId,
                peerId,
                peerName: data.peerName || (data.lastSenderId === peerId ? data.lastSenderName : '') || 'عضو شات مصر',
                peerAvatar: data.peerAvatar || (data.lastSenderId === peerId ? data.senderAvatar : '') || '',
                lastMessage: data.lastMessage || 'رسالة خاصة',
                lastMessageId: data.lastMessageId,
                lastSenderId: data.lastSenderId,
                lastSenderName: data.lastSenderName,
                lastTimestamp: Number(data.lastTimestamp) || Date.now(),
                unreadCount: Math.max(0, Number(data.unreadCount) || 0),
              });
            });
          }
          emit();
        },
        () => {}
      );
    } catch {}
  }

  const unsubSocket = realtimeSocket.subscribeToGlobalDirectMessages((msg, convId) => {
    if (!msg) return;
    const rawRecip = msg.recipientId || (msg as any).receiverId;
    const involvesMe =
      msg.senderId === currentUserId ||
      rawRecip === currentUserId ||
      (Boolean(convId) && convIdHasUser(convId, currentUserId));
    if (!involvesMe) return;
    const isPeer = msg.senderId !== currentUserId;
    const peerId = isPeer ? msg.senderId : rawRecip;
    if (!isValidPeerId(peerId)) return;
    const canonId = getConversationId(currentUserId, peerId);
    ensureRecentRtdbWatcher(canonId);
    const prev = socketMap.get(canonId);
    socketMap.set(canonId, {
      chatId: canonId,
      peerId,
      peerName: isPeer ? msg.senderName : (msg as any).recipientName || prev?.peerName || 'عضو شات مصر',
      peerAvatar: isPeer ? msg.senderAvatar : (msg as any).recipientAvatar || prev?.peerAvatar || '',
      lastMessage: msg.content || msg.text || 'رسالة خاصة',
      lastMessageId: msg.id,
      lastSenderId: msg.senderId,
      lastTimestamp: msg.timestamp || msg.createdAt || Date.now(),
      unreadCount: isPeer ? Math.max(1, (prev?.unreadCount || 0) + (prev?.lastMessageId === msg.id ? 0 : 1)) : 0
    });
    emit();
  });

  const applyUnreadZero = (convId?: string, zeroUserId?: string, explicitPeerId?: string) => {
    if (zeroUserId !== currentUserId) return;
    const peerId = explicitPeerId || (convId ? extractPeerIdFromConvId(convId, currentUserId) : '');
    const canonId = peerId ? getConversationId(currentUserId, peerId) : convId;
    if (!canonId && !peerId) return;
    let changed = false;
    [localMap, socketMap, rtdbMap, rtdbMsgMap, privateFsMap].forEach((m) => {
      const targetKeys = new Set<string>();
      if (canonId && m.has(canonId)) targetKeys.add(canonId);
      if (convId && m.has(convId)) targetKeys.add(convId);
      if (peerId) {
        m.forEach((v, k) => {
          if (v?.peerId === peerId) targetKeys.add(k);
        });
      }
      targetKeys.forEach((k) => {
        const existing = m.get(k);
        if (existing && (existing.unreadCount || 0) > 0) {
          m.set(k, { ...existing, unreadCount: 0 });
          changed = true;
        }
      });
    });
    if (changed) emit();
  };

  const handleRecentBus = (e: MessageEvent) => {
    if (e.data?.type === 'DIRECT_CHATS_UPDATED') {
      applyUnreadZero(e.data?.convId, e.data?.unreadZeroForUserId, e.data?.peerId);
    }
  };
  const handleRecentWindowSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (detail?.type === 'DIRECT_CHATS_UPDATED') {
      applyUnreadZero(detail?.convId, detail?.unreadZeroForUserId, detail?.peerId);
    }
  };
  liveChatBus?.addEventListener('message', handleRecentBus);
  if (typeof window !== 'undefined') {
    window.addEventListener('shat_masr_sync_event', handleRecentWindowSync);
  }

  return () => {
    disposed = true;
    unsubSharedRtdbRecent();
    if (unsubFirestore) unsubFirestore();
    if (unsubRtdbRecent) unsubRtdbRecent();
    unsubFriendsRecent();
    perConvRtdbUnsubs.forEach((unsub) => unsub());
    perConvRtdbUnsubs.clear();
    unsubSocket();
    liveChatBus?.removeEventListener('message', handleRecentBus);
    if (typeof window !== 'undefined') {
      window.removeEventListener('shat_masr_sync_event', handleRecentWindowSync);
    }
  };
}

// ==========================================
// 15. TYPING INDICATOR (Firebase Realtime Database ONLY, throttled >= 2000ms)
// ==========================================
export async function setPrivateTyping(
  currentUserId: string,
  peerId: string,
  senderName: string,
  isTyping: boolean,
  peerSessionId?: string
): Promise<void> {
  if (!currentUserId || !peerId) return;
  const convId = getConversationId(currentUserId, peerId);
  const now = getServerNowMs();
  const throttleKey = `private:${convId}:${currentUserId}`;

  if (isTyping) {
    const lastSentAt = typingThrottleMap.get(throttleKey) || 0;
    if (now - lastSentAt < 2000) return;
    typingThrottleMap.set(throttleKey, now);
  } else {
    typingThrottleMap.delete(throttleKey);
  }

  realtimeSocket.sendPrivateTyping(currentUserId, senderName, peerId, isTyping, peerSessionId);

  if (rtdb) {
    try {
      const typingRef = ref(rtdb, `typing/private/${convId}/${currentUserId}`);
      if (isTyping) {
        await set(typingRef, { isTyping: true, name: senderName, updatedAt: now });
        try {
          onDisconnect(typingRef).remove();
        } catch {}
      } else {
        await remove(typingRef).catch(() => {});
      }
    } catch {}
  }
}

export function subscribeToPrivateTyping(
  currentUserId: string,
  peerId: string,
  onTypingChange: (isTyping: boolean, senderName?: string) => void
): () => void {
  if (!currentUserId || !peerId) {
    onTypingChange(false);
    return () => {};
  }
  const convId = getConversationId(currentUserId, peerId);
  let lastUpdatedAt = 0;
  let currentTyping = false;
  let currentName = '';

  const applyUpdate = (isTyping: boolean, senderName: string, updatedAt: number) => {
    const fresh = isTyping && getServerNowMs() - updatedAt < 6000;
    if (updatedAt >= lastUpdatedAt || !fresh) {
      lastUpdatedAt = Math.max(lastUpdatedAt, updatedAt);
      currentTyping = fresh;
      if (senderName) currentName = senderName;
      onTypingChange(fresh, currentName);
    }
  };

  const unsubSocket = realtimeSocket.subscribeToPrivateTyping(peerId, (isTyping, senderName) => {
    applyUpdate(isTyping, senderName || '', getServerNowMs());
  });

  // RTDB onValue listener ONLY (`typing/private/{convId}/{peerId}`)
  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdb = onValue(ref(rtdb, `typing/private/${convId}/${peerId}`), (snap) => {
        const val = snap.val();
        if (val && typeof val === 'object') {
          applyUpdate(Boolean(val.isTyping), String(val.name || ''), Number(val.updatedAt) || 0);
        } else {
          applyUpdate(false, currentName, getServerNowMs());
        }
      });
    } catch {}
  }

  const expiryTimer = setInterval(() => {
    if (currentTyping && getServerNowMs() - lastUpdatedAt >= 6000) {
      currentTyping = false;
      onTypingChange(false, currentName);
    }
  }, 2000);

  return () => {
    unsubSocket();
    if (unsubRtdb) unsubRtdb();
    clearInterval(expiryTimer);
  };
}

export async function setRoomTyping(
  roomId: string,
  user: User,
  isTyping: boolean
): Promise<void> {
  if (!roomId || !user?.id) return;
  const now = getServerNowMs();
  const throttleKey = `room:${roomId}:${user.id}`;

  if (isTyping) {
    const lastSentAt = typingThrottleMap.get(throttleKey) || 0;
    if (now - lastSentAt < 2000) return;
    typingThrottleMap.set(throttleKey, now);
  } else {
    typingThrottleMap.delete(throttleKey);
  }

  realtimeSocket.sendRoomTyping(roomId, user.id, user.name, isTyping);

  liveChatBus?.postMessage({
    type: 'ROOM_TYPING_UPDATE',
    roomId,
    user: { id: user.id, name: user.name },
    isTyping
  });

  if (rtdb) {
    try {
      const typingRef = ref(rtdb, `typing/rooms/${roomId}/${user.id}`);
      if (isTyping) {
        await set(typingRef, {
          id: user.id,
          name: user.name || 'عضو شات مصر',
          isTyping: true,
          updatedAt: now
        });
        try {
          onDisconnect(typingRef).remove();
        } catch {}
      } else {
        await remove(typingRef).catch(() => {});
      }
    } catch {}
  }
}

export function subscribeToRoomTyping(
  roomId: string,
  currentUserId: string,
  onTypingUsers: (users: { id: string; name: string }[]) => void
): () => void {
  const wsTypingMap = new Map<string, { id: string; name: string; timestamp: number }>();
  const rtdbTypingMap = new Map<string, { id: string; name: string; timestamp: number }>();

  const emitTyping = () => {
    const now = getServerNowMs();
    const merged = new Map<string, { id: string; name: string }>();

    wsTypingMap.forEach((u, id) => {
      if (id !== currentUserId && now - u.timestamp < 5500) {
        merged.set(id, { id: u.id, name: u.name });
      } else if (now - u.timestamp >= 5500) {
        wsTypingMap.delete(id);
      }
    });

    rtdbTypingMap.forEach((u, id) => {
      if (id !== currentUserId && now - u.timestamp < 6500) {
        merged.set(id, { id: u.id, name: u.name });
      } else if (now - u.timestamp >= 6500) {
        rtdbTypingMap.delete(id);
      }
    });

    onTypingUsers(Array.from(merged.values()));
  };

  const unsubSocketTyping = realtimeSocket.subscribeToRoomTyping(roomId, (uid, uName, isTyping) => {
    if (uid && uid !== currentUserId) {
      if (isTyping) {
        wsTypingMap.set(uid, { id: uid, name: uName || 'عضو شات مصر', timestamp: getServerNowMs() });
      } else {
        wsTypingMap.delete(uid);
      }
      emitTyping();
    }
  });

  // Real-time Firebase RTDB typing listener (`typing/rooms/{roomId}`)
  let unsubRtdbTyping: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdbTyping = onValue(ref(rtdb, `typing/rooms/${roomId}`), (snap) => {
        const val = snap.val();
        const now = getServerNowMs();
        rtdbTypingMap.clear();
        if (val && typeof val === 'object') {
          Object.entries(val).forEach(([uid, entry]: [string, any]) => {
            if (!entry || uid === currentUserId || !entry.isTyping) return;
            const ts = Number(entry.updatedAt) || now;
            if (now - ts < 6500) {
              rtdbTypingMap.set(uid, {
                id: entry.id || uid,
                name: entry.name || 'عضو شات مصر',
                timestamp: ts
              });
            }
          });
        }
        emitTyping();
      });
    } catch {}
  }

  const handleBroadcast = (e: MessageEvent) => {
    if (e.data?.type === 'ROOM_TYPING_UPDATE' && e.data.roomId === roomId) {
      const u = e.data.user;
      if (u && u.id !== currentUserId) {
        if (e.data.isTyping) {
          wsTypingMap.set(u.id, { id: u.id, name: u.name, timestamp: getServerNowMs() });
        } else {
          wsTypingMap.delete(u.id);
        }
        emitTyping();
      }
    }
  };
  liveChatBus?.addEventListener('message', handleBroadcast);

  const sweepInterval = setInterval(emitTyping, 2500);

  return () => {
    clearInterval(sweepInterval);
    unsubSocketTyping();
    if (unsubRtdbTyping) unsubRtdbTyping();
    liveChatBus?.removeEventListener('message', handleBroadcast);
  };
}

export function subscribeToAllRoomsTypingFromRTDB(
  onTypingMap: (typingByRoom: Record<string, { id: string; name: string }[]>) => void
): () => void {
  if (!rtdb) {
    onTypingMap({});
    return () => {};
  }
  let latestVal: Record<string, any> | null = null;

  const emit = () => {
    const now = getServerNowMs();
    const next: Record<string, { id: string; name: string }[]> = {};
    if (latestVal && typeof latestVal === 'object') {
      Object.entries(latestVal).forEach(([roomId, usersObj]: [string, any]) => {
        if (!usersObj || typeof usersObj !== 'object') return;
        const active: { id: string; name: string }[] = [];
        Object.entries(usersObj).forEach(([uid, entry]: [string, any]) => {
          if (!entry || !entry.isTyping) return;
          const ts = Number(entry.updatedAt) || 0;
          if (ts > 0 && now - ts < 6500) {
            active.push({
              id: entry.id || uid,
              name: entry.name || 'عضو شات مصر'
            });
          }
        });
        if (active.length > 0) {
          next[roomId] = active;
        }
      });
    }
    onTypingMap(next);
  };

  let unsub: (() => void) | null = null;
  try {
    unsub = onValue(ref(rtdb, 'typing/rooms'), (snap) => {
      latestVal = snap.val();
      emit();
    });
  } catch {}

  const sweepTimer = setInterval(emit, 2500);

  return () => {
    if (unsub) unsub();
    clearInterval(sweepTimer);
  };
}

// ==========================================
// 16. MESSAGE REACTIONS & ROOM READ RECEIPTS
// ==========================================
export async function markRoomPrivateMessagesAsRead(
  roomId: string,
  currentUserId: string,
  messages: Message[]
): Promise<void> {
  if (!roomId || !currentUserId || !messages.length) return;
  const unread = messages.filter(
    m =>
      (m.isPrivate || m.type === 'private') &&
      m.senderId !== currentUserId &&
      (!m.recipientId || m.recipientId === currentUserId) &&
      m.status !== 'read'
  );
  if (unread.length === 0) return;

  const unreadIds = unread.map(m => m.id);
  const localKey = `messages_room_${roomId}`;

  try {
    const raw = localStorage.getItem(localKey);
    if (raw) {
      const list: Message[] = JSON.parse(raw);
      const updated = list.map(m => (unreadIds.includes(m.id) ? { ...m, status: 'read' as const } : m));
      localStorage.setItem(localKey, JSON.stringify(updated));
    }
  } catch {}

  realtimeSocket.sendRoomMessagesRead(roomId, currentUserId, unreadIds);
  liveChatBus?.postMessage({
    type: 'ROOM_MESSAGES_READ_UPDATE',
    roomId,
    readerId: currentUserId,
    messageIds: unreadIds
  });

  for (const id of unreadIds) {
    if (db) {
      try {
        await setDoc(doc(db, 'rooms', roomId, 'messages', id), { status: 'read' }, { merge: true });
      } catch {}
    }
  }
}

function computeNextMessageReactions(
  source: {
    reactions?: Record<string, number>;
    userReactions?: Record<string, string>;
    reactionUsers?: Record<string, string[]>;
  },
  emoji: string,
  userId: string,
  userName: string
): {
  reactions: Record<string, number>;
  userReactions: Record<string, string>;
  reactionUsers: Record<string, string[]>;
} {
  const nextReactions: Record<string, number> = { ...(source.reactions || {}) };
  const nextUserReactions: Record<string, string> = { ...(source.userReactions || {}) };
  const nextReactionUsers: Record<string, string[]> = {};
  if (source.reactionUsers) {
    Object.keys(source.reactionUsers).forEach((k) => {
      if (Array.isArray(source.reactionUsers![k])) {
        nextReactionUsers[k] = [...source.reactionUsers![k]];
      }
    });
  }

  const existingReaction = nextUserReactions[userId];
  if (existingReaction === emoji) {
    nextReactions[emoji] = Math.max(0, (nextReactions[emoji] || 1) - 1);
    if (nextReactions[emoji] === 0) delete nextReactions[emoji];
    delete nextUserReactions[userId];
    if (nextReactionUsers[emoji]) {
      nextReactionUsers[emoji] = nextReactionUsers[emoji].filter((name) => name !== userName);
      if (nextReactionUsers[emoji].length === 0) delete nextReactionUsers[emoji];
    }
  } else {
    if (existingReaction && nextReactions[existingReaction]) {
      nextReactions[existingReaction] = Math.max(0, nextReactions[existingReaction] - 1);
      if (nextReactions[existingReaction] === 0) delete nextReactions[existingReaction];
      if (nextReactionUsers[existingReaction]) {
        nextReactionUsers[existingReaction] = nextReactionUsers[existingReaction].filter((name) => name !== userName);
        if (nextReactionUsers[existingReaction].length === 0) delete nextReactionUsers[existingReaction];
      }
    }
    nextReactions[emoji] = (nextReactions[emoji] || 0) + 1;
    nextUserReactions[userId] = emoji;
    if (!nextReactionUsers[emoji]) nextReactionUsers[emoji] = [];
    if (!nextReactionUsers[emoji].includes(userName)) {
      nextReactionUsers[emoji].push(userName);
    }
  }

  return {
    reactions: nextReactions,
    userReactions: nextUserReactions,
    reactionUsers: nextReactionUsers,
  };
}

function broadcastRoomReactionUpdate(roomId: string, messageId: string, updatedMsg: Message): void {
  realtimeSocket.sendMessageReaction(
    roomId,
    messageId,
    updatedMsg.reactions || {},
    updatedMsg.userReactions || {},
    updatedMsg.reactionUsers || {}
  );
  liveChatBus?.postMessage({
    type: 'MESSAGE_REACTION_UPDATE',
    roomId,
    messageId,
    updatedMessage: updatedMsg,
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('shat_masr_sync_event', {
        detail: {
          type: 'MESSAGE_REACTION_UPDATE',
          roomId,
          messageId,
          updatedMessage: updatedMsg,
        },
      })
    );
  }
}

export async function toggleMessageReaction(
  roomId: string,
  messageId: string,
  emoji: string,
  userId: string,
  userName: string,
  fallbackMessage?: Message
): Promise<void> {
  if (!roomId || !messageId || !emoji || !userId) return;
  const localKey = `messages_room_${roomId}`;
  let updatedMsg: Message | null = null;

  try {
    const raw = localStorage.getItem(localKey);
    const list: Message[] = raw ? JSON.parse(raw) : [];
    let target = list.find((m) => m.id === messageId);
    if (!target && fallbackMessage) {
      target = { ...fallbackMessage };
      list.push(target);
    }
    if (target) {
      const computed = computeNextMessageReactions(target, emoji, userId, userName);
      target.reactions = computed.reactions;
      target.userReactions = computed.userReactions;
      target.reactionUsers = computed.reactionUsers;
      updatedMsg = { ...target };
      localStorage.setItem(localKey, JSON.stringify(list));
    }
  } catch {}

  if (!updatedMsg && fallbackMessage) {
    const computed = computeNextMessageReactions(fallbackMessage, emoji, userId, userName);
    updatedMsg = {
      ...fallbackMessage,
      reactions: computed.reactions,
      userReactions: computed.userReactions,
      reactionUsers: computed.reactionUsers,
    };
  }

  if (updatedMsg) {
    broadcastRoomReactionUpdate(roomId, messageId, updatedMsg);
  }

  // Atomic Firestore transaction so simultaneous ❤️ taps never overwrite each other
  if (db) {
    const msgDocRef = doc(db, 'rooms', roomId, 'messages', messageId);
    try {
      const committedReactions = await runTransaction(db, async (tx) => {
        const snap = await tx.get(msgDocRef);
        const base = snap.exists() ? (snap.data() as any) : (fallbackMessage || updatedMsg || {});
        const computed = computeNextMessageReactions(base, emoji, userId, userName);
        if (snap.exists()) {
          tx.set(
            msgDocRef,
            {
              reactions: computed.reactions,
              userReactions: computed.userReactions,
              reactionUsers: computed.reactionUsers,
            },
            { merge: true }
          );
        } else if (fallbackMessage) {
          tx.set(
            msgDocRef,
            {
              id: messageId,
              text: fallbackMessage.content || fallbackMessage.text || '',
              content: fallbackMessage.content || fallbackMessage.text || '',
              userId: fallbackMessage.senderId,
              senderId: fallbackMessage.senderId,
              userName: fallbackMessage.senderName,
              senderName: fallbackMessage.senderName,
              type: fallbackMessage.type || 'text',
              createdAt: fallbackMessage.createdAt || Date.now(),
              timestamp: fallbackMessage.timestamp || Date.now(),
              reactions: computed.reactions,
              userReactions: computed.userReactions,
              reactionUsers: computed.reactionUsers,
            },
            { merge: true }
          );
        }
        return computed;
      });

      if (updatedMsg) {
        const syncedMsg: Message = {
          ...updatedMsg,
          reactions: committedReactions.reactions,
          userReactions: committedReactions.userReactions,
          reactionUsers: committedReactions.reactionUsers,
        };
        try {
          const raw = localStorage.getItem(localKey);
          const list: Message[] = raw ? JSON.parse(raw) : [];
          const idx = list.findIndex((m) => m.id === messageId);
          if (idx >= 0) {
            list[idx] = syncedMsg;
          } else {
            list.push(syncedMsg);
          }
          localStorage.setItem(localKey, JSON.stringify(list));
        } catch {}
        broadcastRoomReactionUpdate(roomId, messageId, syncedMsg);
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `rooms/${roomId}/messages/${messageId}/reactions`);
    }
  }
}

// ==========================================
// 17. MESSAGE DELETION (Rooms & Direct Chats)
// ==========================================
export async function deleteRoomMessage(roomId: string, messageId: string): Promise<boolean> {
  const localKey = `messages_room_${roomId}`;
  const deletedStorageKey = `shat_masr_deleted_room_msgs_${roomId}`;
  persistDeletedIdStorage(deletedStorageKey, messageId);

  // 1. Immediate local storage purge
  try {
    const raw = localStorage.getItem(localKey);
    if (raw) {
      const list: Message[] = JSON.parse(raw);
      const filtered = list.filter(m => m.id !== messageId && m.tempId !== messageId);
      localStorage.setItem(localKey, JSON.stringify(filtered));
    }
  } catch {}

  // 2. Broadcast immediately to WebSocket peers, open tabs & same tab
  realtimeSocket.sendRoomMessageDeleted(roomId, messageId);
  liveChatBus?.postMessage({
    type: 'ROOM_MESSAGE_DELETED',
    roomId,
    messageId
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', {
      detail: { type: 'ROOM_MESSAGE_DELETED', roomId, messageId }
    }));
  }

  // 3. Delete document from RTDB & Firestore
  if (rtdb) {
    remove(ref(rtdb, `messages/${roomId}/${messageId}`)).catch(() => {});
  }
  if (db) {
    try {
      const docRef = doc(db, 'rooms', roomId, 'messages', messageId);
      await deleteDoc(docRef);
    } catch (e) {
      console.warn("Firestore message delete notice:", e);
    }
  }

  return true;
}

export async function deleteDirectMessage(
  userId1: string,
  userId2: string,
  messageId: string
): Promise<boolean> {
  const convId = getConversationId(userId1, userId2);
  const localKey = `direct_messages_${convId}`;
  const deletedStorageKey = `shat_masr_deleted_dm_msgs_${convId}`;
  persistDeletedIdStorage(deletedStorageKey, messageId);

  try {
    const raw = localStorage.getItem(localKey);
    if (raw) {
      const list: Message[] = JSON.parse(raw);
      const filtered = list.filter(m => m.id !== messageId && m.tempId !== messageId);
      localStorage.setItem(localKey, JSON.stringify(filtered));
    }
  } catch {}

  liveChatBus?.postMessage({
    type: 'DIRECT_MESSAGE_DELETED',
    convId,
    messageId
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', {
      detail: { type: 'DIRECT_MESSAGE_DELETED', convId, messageId }
    }));
  }

  if (rtdb) {
    remove(ref(rtdb, `privateMessages/${convId}/${messageId}`)).catch(() => {});
  }
  if (db) {
    try {
      await deleteDoc(doc(db, 'privateChats', convId, 'messages', messageId));
    } catch (e) {
      console.warn('Firestore direct message delete notice:', e);
    }
  }

  return true;
}

export async function hideDirectMessageForUser(
  userId1: string,
  userId2: string,
  messageId: string,
  hidingUserId: string
): Promise<boolean> {
  if (!userId1 || !userId2 || !messageId || !hidingUserId) return false;
  const convId = getConversationId(userId1, userId2);
  const localKey = `direct_messages_${convId}`;
  let updatedMsg: Message | null = null;

  try {
    const raw = localStorage.getItem(localKey);
    if (raw) {
      const list: Message[] = JSON.parse(raw);
      const next = list.map((m) => {
        if (m.id === messageId || m.tempId === messageId) {
          const patched = {
            ...m,
            hiddenFor: { ...(m.hiddenFor || {}), [hidingUserId]: true },
          };
          updatedMsg = patched;
          return patched;
        }
        return m;
      });
      localStorage.setItem(localKey, JSON.stringify(next));
    }
  } catch {}

  if (updatedMsg) {
    liveChatBus?.postMessage({ type: 'DIRECT_MESSAGE_UPDATE', convId, message: updatedMsg });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('shat_masr_sync_event', {
          detail: { type: 'DIRECT_MESSAGE_UPDATE', convId, message: updatedMsg },
        })
      );
    }
  }

  if (db) {
    try {
      await setDoc(
        doc(db, 'privateChats', convId, 'messages', messageId),
        { [`hiddenFor.${hidingUserId}`]: true },
        { merge: true }
      );
    } catch (e) {
      console.warn('Firestore hide DM for user notice:', e);
    }
  }

  return true;
}

export async function toggleDirectMessageReaction(
  userId1: string,
  userId2: string,
  messageId: string,
  emoji: string,
  actingUserId: string,
  actingUserName: string,
  fallbackMessage?: Message
): Promise<void> {
  if (!userId1 || !userId2 || !messageId || !emoji || !actingUserId) return;
  const convId = getConversationId(userId1, userId2);
  const localKey = `direct_messages_${convId}`;
  let updatedMsg: Message | null = null;

  try {
    const raw = localStorage.getItem(localKey);
    const list: Message[] = raw ? JSON.parse(raw) : [];
    const target = list.find((m) => m.id === messageId) || (fallbackMessage ? { ...fallbackMessage } : null);
    if (target) {
      const computed = computeNextMessageReactions(target, emoji, actingUserId, actingUserName);
      updatedMsg = {
        ...target,
        reactions: computed.reactions,
        userReactions: computed.userReactions,
        reactionUsers: computed.reactionUsers,
      };
      const idx = list.findIndex((m) => m.id === messageId);
      if (idx >= 0) list[idx] = updatedMsg;
      else list.push(updatedMsg);
      localStorage.setItem(localKey, JSON.stringify(list));
    }
  } catch {}

  if (updatedMsg) {
    liveChatBus?.postMessage({ type: 'DIRECT_MESSAGE_UPDATE', convId, message: updatedMsg });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('shat_masr_sync_event', {
          detail: { type: 'DIRECT_MESSAGE_UPDATE', convId, message: updatedMsg },
        })
      );
    }
  }

  if (db) {
    const msgRef = doc(db, 'privateChats', convId, 'messages', messageId);
    try {
      const committed = await runTransaction(db, async (tx) => {
        const snap = await tx.get(msgRef);
        const base = snap.exists() ? (snap.data() as any) : (fallbackMessage || updatedMsg || {});
        const computed = computeNextMessageReactions(base, emoji, actingUserId, actingUserName);
        tx.set(
          msgRef,
          {
            reactions: computed.reactions,
            userReactions: computed.userReactions,
            reactionUsers: computed.reactionUsers,
          },
          { merge: true }
        );
        return computed;
      });
      if (updatedMsg) {
        const synced = {
          ...updatedMsg,
          reactions: committed.reactions,
          userReactions: committed.userReactions,
          reactionUsers: committed.reactionUsers,
        };
        liveChatBus?.postMessage({ type: 'DIRECT_MESSAGE_UPDATE', convId, message: synced });
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `privateChats/${convId}/messages/${messageId}/reactions`);
    }
  }
}

/**
 * Checks whether this is the user's first entry into a public chat room.
 * Persists across sessions in localStorage + Firestore (users/{userId}.welcomedRooms) + RTDB.
 */
export async function checkAndMarkFirstPublicRoomEntry(
  userId: string,
  roomId: string
): Promise<boolean> {
  if (!userId || !roomId) return false;
  const storageKey = `shat_masr_welcomed_rooms_${userId}`;

  let localRooms: string[] = [];
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) localRooms = parsed;
    }
  } catch {}

  if (localRooms.includes(roomId)) {
    return false;
  }

  // Verify against Firestore in case the user is logging in on a fresh device/browser
  if (db) {
    try {
      const userSnap = await getDoc(doc(db, 'users', userId));
      if (userSnap.exists()) {
        const data = userSnap.data();
        const remoteRooms: string[] = Array.isArray(data?.welcomedRooms) ? data.welcomedRooms : [];
        if (remoteRooms.includes(roomId)) {
          try {
            localStorage.setItem(storageKey, JSON.stringify(Array.from(new Set([...localRooms, ...remoteRooms]))));
          } catch {}
          return false;
        }
      }
    } catch (err) {
      console.warn('Firestore welcomedRooms check notice:', err);
    }
  }

  // Mark as welcomed immediately across localStorage, RTDB, and Firestore
  try {
    localStorage.setItem(storageKey, JSON.stringify(Array.from(new Set([...localRooms, roomId]))));
  } catch {}

  if (rtdb) {
    try {
      await set(ref(rtdb, `users/${userId}/welcomedRooms/${roomId}`), true);
    } catch {}
  }

  if (db) {
    try {
      await setDoc(
        doc(db, 'users', userId),
        { welcomedRooms: arrayUnion(roomId) },
        { merge: true }
      );
    } catch (err) {
      console.warn('Firestore welcomedRooms update notice:', err);
    }
  }

  return true;
}

/**
 * Atomic, strictly monotonic cumulative visitors counter (never decreases).
 * Combines Firestore (`stats/visitors` with `increment(1)` & `onSnapshot`), RTDB `runTransaction`, WebSocket & REST API.
 */
export function syncCumulativeVisitorsRealtime(
  visitToken: string,
  shouldIncrementThisSession: boolean,
  localBaseline: number,
  onCountUpdate: (highestCount: number) => void
): () => void {
  void localBaseline; // Legacy argument retained for existing callers.
  const VISITOR_COUNT_CACHE_KEY = 'shat_masr_cumulative_visitors_count';
  let lastEmittedVal = 0;
  let visitorRegistrationStarted = false;
  let disposed = false;

  // Keep the last confirmed cumulative value through temporary empty snapshots,
  // reconnects, and permission/read interruptions. This cache never increments
  // the authoritative count; it only prevents a previously confirmed total
  // from being visually reset on this device.
  try {
    const cached = Number(localStorage.getItem(VISITOR_COUNT_CACHE_KEY));
    if (Number.isFinite(cached) && cached > 0) lastEmittedVal = Math.floor(cached);
  } catch {}

  const emitCount = (count: number) => {
    const candidate = Math.max(0, Math.floor(Number(count) || 0));
    const safeCount = Math.max(lastEmittedVal, candidate);
    if (safeCount === lastEmittedVal) return;
    lastEmittedVal = safeCount;
    try { localStorage.setItem(VISITOR_COUNT_CACHE_KEY, String(safeCount)); } catch {}
    onCountUpdate(safeCount);
  };

  // Hydrate the UI from the last confirmed value before the server listener responds.
  onCountUpdate(lastEmittedVal);

  if (!rtdb) {
    emitCount(0);
    console.warn('[Counters] Realtime Database is unavailable; visitor total cannot be confirmed.');
    return () => {};
  }

  const registerFirstVisit = () => {
    if (!shouldIncrementThisSession || !visitToken || visitorRegistrationStarted || disposed) return;
    visitorRegistrationStarted = true;
    const ownVisitorRef = ref(rtdb!, 'visitors/' + visitToken);
    rtdbRunTransaction(ownVisitorRef, (current) => {
      if (current !== null && current !== undefined) return;
      return {
        visitorId: visitToken,
        firstSeenAt: rtdbServerTimestamp(),
        firstSeenAtMs: getServerNowMs()
      };
    }).catch((error) => {
      visitorRegistrationStarted = false;
      console.warn('[Counters] First-time visitor registration failed.', error);
    });
  };

  const visitorsRef = ref(rtdb, 'visitors');
  const unsubVisitors = onValue(
    visitorsRef,
    (snapshot) => {
      const raw = snapshot.val();
      const entries = raw && typeof raw === 'object'
        ? Object.entries(raw as Record<string, unknown>).filter(([visitorId, entry]) => {
            if (!entry || typeof entry !== 'object') return false;
            const record = entry as Record<string, unknown>;
            return record.visitorId === visitorId && typeof record.firstSeenAtMs === 'number';
          })
        : [];
      emitCount(entries.length);
      // The stable device token is registered only if it has never been recorded.
      // The RTDB transaction prevents duplicate counts across tabs and reconnects.
      registerFirstVisit();
    },
    (error) => {
      console.warn('[Counters] Unable to read the authoritative /visitors total.', error);
    }
  );

  return () => {
    disposed = true;
    unsubVisitors();
  };
}

// ==========================================
// 28. PRESENCE ROOM TRACKER, THEME SETTINGS, APP VERSION CHECK, STORIES, XP & DAILY BACKUPS
// ==========================================

export const CLIENT_APP_VERSION = '2.4.0';

const lastPresenceRoomFsWrite = new Map<string, { roomId: string | null; at: number }>();

export async function updatePresenceCurrentRoom(uid: string, roomId: string | null): Promise<void> {
  if (!uid) return;
  const nowTs = getServerNowMs();
  if (rtdb) {
    try {
      await update(ref(rtdb, `presence/${uid}`), {
        userId: uid,
        currentRoom: roomId || null,
        isOnline: true,
        lastSeen: rtdbServerTimestamp(),
        lastSeenMs: nowTs
      }).catch(() => {});
    } catch {}
  }
  if (db && !isFirestoreQuotaExceeded && Date.now() >= firestoreWritePausedUntil) {
    const prev = lastPresenceRoomFsWrite.get(uid);
    const normalizedRoom = roomId || null;
    if (!prev || prev.roomId !== normalizedRoom || nowTs - prev.at >= 4 * 60 * 1000) {
      lastPresenceRoomFsWrite.set(uid, { roomId: normalizedRoom, at: nowTs });
    }
  }
}

export async function markUserPresenceOffline(uid: string, roomId?: string | null): Promise<void> {
  if (!uid) return;
  const nowTs = getServerNowMs();
  if (typeof navigator !== 'undefined') {
    const payload = JSON.stringify({ userId: uid, roomId: roomId || undefined });
    try {
      const sent = typeof navigator.sendBeacon === 'function'
        ? navigator.sendBeacon('/api/presence/offline', new Blob([payload], { type: 'application/json' }))
        : false;
      if (!sent && typeof fetch === 'function') {
        fetch('/api/presence/offline', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    } catch {}
  }
  if (rtdb) {
    try {
      await update(ref(rtdb, `presence/${uid}`), {
        isOnline: false,
        online: false,
        status: 'offline',
        currentRoom: null,
        currentPage: null,
        lastSeen: rtdbServerTimestamp(),
        lastSeenMs: nowTs
      }).catch(() => {});
    } catch {}
  }
}

export function subscribeToAllRoomsOnlineCounts(
  currentUserId: string,
  onCountsChange: (counts: Record<string, number>) => void
): () => void {
  const cacheKey = 'shat_masr_room_online_counts';
  let latestPresenceVal: Record<string, any> | null = null;

  try {
    const raw = localStorage.getItem(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        onCountsChange(parsed);
      }
    }
  } catch {}

  const recomputeAndEmit = () => {
    const now = getServerNowMs();
    const roomUsers = new Map<string, Set<string>>();
    const ingestPresenceSource = (source: Record<string, any> | null) => {
      if (!source || typeof source !== 'object') return;
      Object.entries(source).forEach(([uid, uData]: [string, any]) => {
        if (!uData || typeof uData !== 'object') return;
        if (uData.isOnline !== true || uData.status === 'offline') return;
        const roomId = typeof uData.currentRoom === 'string' ? uData.currentRoom.trim() : '';
        if (!roomId) return;
        const seen = resolveTimestampMs(uData.lastSeen ?? uData.lastSeenMs ?? uData.updatedAt) || 0;
        if (uid === currentUserId || (seen > 0 && now - seen <= PRESENCE_OFFLINE_TIMEOUT_MS)) {
          if (!roomUsers.has(roomId)) roomUsers.set(roomId, new Set());
          roomUsers.get(roomId)!.add(uid);
        }
      });
    };
    ingestPresenceSource(latestPresenceVal);

    const counts: Record<string, number> = {};
    roomUsers.forEach((uidSet, roomId) => {
      counts[roomId] = uidSet.size;
    });

    try {
      localStorage.setItem(cacheKey, JSON.stringify(counts));
    } catch {}
    onCountsChange(counts);
  };

  const unsubRtdb = subscribeSharedRtdbPresence((val) => {
    latestPresenceVal = val;
    recomputeAndEmit();
  });

  const sweepTimer = setInterval(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    recomputeAndEmit();
  }, 10000);

  return () => {
    unsubRtdb();
    clearInterval(sweepTimer);
  };
}

export function subscribeToRegisteredUsersCount(
  onUpdate: (
    registeredCount: number,
    registeredUsers: User[],
    allUsers?: User[],
    hasFirestoreDirectory?: boolean
  ) => void
): () => void {
  // Never present a device-local cached value as the shared member total.
  let lastCount = 0;

  let fsUsersMap = new Map<string, User>();
  let rtdbUsersMap = new Map<string, User>();
  const rtdbRankPatchesMap = new Map<string, Partial<User>>();
  let fsHasServer = false;
  let rtdbHasServer = false;
  let rtdbRawUsersCount = 0;

  const emitMembers = () => {
    const nowMs = getServerNowMs();
    const combined = new Map<string, User>();
    rtdbUsersMap.forEach((u, id) => {
      const rankPatch = rtdbRankPatchesMap.get(id);
      combined.set(id, rankPatch ? ({ ...u, ...rankPatch } as User) : u);
    });
    fsUsersMap.forEach((u, id) => {
      const rankPatch = rtdbRankPatchesMap.get(id);
      combined.set(id, { ...(combined.get(id) || {}), ...u, ...(rankPatch || {}) } as User);
    });

    const allUsers = Array.from(combined.values());
    const hasFirestoreDirectory = fsHasServer || rtdbHasServer;
    const normalizedOwnerEmail = PRIMARY_OWNER_EMAIL.toLowerCase().trim();
    const upgradedUsers = allUsers.flatMap((u) => {
      if (!u || !u.id) return [];
      const isGuestRec =
        u.role === 'guest' ||
        Boolean(u.isGuest) ||
        u.authProvider === 'guest' ||
        String(u.id).startsWith('guest_');
      if (isGuestRec) return [];

      const userEmail = String((u as any).email || '').toLowerCase().trim();
      let effectiveRole =
        userEmail === normalizedOwnerEmail
          ? 'owner'
          : (u.role as string) === 'super_admin'
          ? 'admin'
          : u.role;

      const exp = Number((u as any).vipExpiresAt || (u as any).vipActiveUntil || 0);
      if (String(effectiveRole || '').startsWith('vip_') && exp > 0 && exp <= nowMs) {
        effectiveRole = 'member';
      }

      // The header's members counter is strictly paid VIP memberships.
      // Owner/admin privileges are not paid memberships and must not inflate it.
      return isStrictPaidVipRole(effectiveRole)
        ? [{ ...u, role: effectiveRole as User['role'] }]
        : [];
    });

    const registeredUsers = allUsers.filter((u) => {
      if (!u || !u.id) return false;
      return !(
        u.role === 'guest' ||
        Boolean(u.isGuest) ||
        u.authProvider === 'guest' ||
        String(u.id).startsWith('guest_')
      );
    });
    if (!hasFirestoreDirectory && lastCount > 0 && registeredUsers.length < lastCount) {
      return;
    }
    // Firestore's server-confirmed users directory is the authoritative source
    // when RTDB /users is private to each account. Count active VIP, admin, and owner roles.
    const nextCount = hasFirestoreDirectory ? upgradedUsers.length : 0;
    lastCount = nextCount;
    console.info('[Counters] source=/users paidVipCount=' + nextCount + ' rawUsers=' + rtdbRawUsersCount);
    onUpdate(nextCount, upgradedUsers, allUsers, hasFirestoreDirectory);
  };

  const unsubFs = subscribeSharedFirestoreUsers((usersMap, meta) => {
    fsUsersMap = usersMap;
    if (meta && !meta.fromCache) {
      fsHasServer = true;
    }
    emitMembers();
  });

  let unsubRtdb: (() => void) | null = null;
  let unsubRtdbRanks: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdb = onValue(
        ref(rtdb, 'users'),
        (snap) => {
          const val = snap.val();
          const uniqueUserIds = new Set<string>();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([uid, entry]: [string, any]) => {
              if (entry === null || entry === undefined) return;
              const profile = entry?.live_profile && typeof entry.live_profile === 'object' ? entry.live_profile : entry;
              uniqueUserIds.add(String(profile?.uid || profile?.id || uid));
            });
          }
          rtdbRawUsersCount = uniqueUserIds.size;
          rtdbUsersMap = new Map<string, User>();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([uid, entry]: [string, any]) => {
              const p =
                entry?.live_profile ||
                (entry && typeof entry === 'object' && (entry.name || entry.role || entry.id) ? entry : null);
              if (!p || typeof p !== 'object') return;
              const resolvedId = String(p.id || uid);
              const isGuestRec =
                resolvedId.startsWith('guest_') ||
                p.role === 'guest' ||
                p.isGuest === true ||
                p.authProvider === 'guest';
              rtdbUsersMap.set(resolvedId, {
                ...p,
                id: resolvedId,
                name: p.name || (isGuestRec ? 'زائر شات مصر' : 'عضو شات مصر'),
                username: p.username || 'user',
                avatar: p.avatar || p.photoURL || p.image || '',
                role: p.role || (isGuestRec ? 'guest' : 'member'),
                isGuest: isGuestRec,
                authProvider: isGuestRec ? 'guest' : 'google',
              } as User);
            });
          }
          rtdbHasServer = true;
          console.info('[Counters] source=/users rawCount=' + rtdbRawUsersCount);
          emitMembers();
        },
        () => {
          emitMembers();
        }
      );
    } catch {}

    try {
      unsubRtdbRanks = onValue(
        ref(rtdb, 'app_config/user_ranks'),
        (snap) => {
          const val = snap.val();
          rtdbRankPatchesMap.clear();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([uid, entry]: [string, any]) => {
              if (!entry || typeof entry !== 'object') return;
              const patch: Partial<User> = {};
              if (entry.role !== undefined) patch.role = entry.role;
              if (entry.vipExpiresAt !== undefined) patch.vipExpiresAt = Number(entry.vipExpiresAt) || undefined;
              if (entry.vipActiveUntil !== undefined) patch.vipActiveUntil = Number(entry.vipActiveUntil) || undefined;
              if (entry.rank !== undefined) patch.rank = entry.rank;
              if (entry.vipBadge !== undefined) patch.vipBadge = entry.vipBadge;
              if (entry.nameColor !== undefined) patch.nameColor = entry.nameColor;
              if (entry.frameStyle !== undefined) patch.frameStyle = entry.frameStyle;
              if (entry.name !== undefined) patch.name = entry.name;
              if (entry.avatar !== undefined) patch.avatar = entry.avatar;
              if (entry.verified !== undefined) patch.verified = Boolean(entry.verified);
              if (entry.isBanned !== undefined) patch.isBanned = Boolean(entry.isBanned);
              if (entry.bannedUntil !== undefined) patch.bannedUntil = entry.bannedUntil;
              if (entry.isMuted !== undefined) patch.isMuted = Boolean(entry.isMuted);
              rtdbRankPatchesMap.set(uid, patch);
            });
          }
          emitMembers();
        },
        () => {}
      );
    } catch {}
  }

  const safetyTimer = setTimeout(() => {
    emitMembers();
  }, 3500);

  return () => {
    clearTimeout(safetyTimer);
    unsubFs();
    if (unsubRtdb) unsubRtdb();
    if (unsubRtdbRanks) unsubRtdbRanks();
  };
}

export interface UserThemeSettings {
  isDarkMode: boolean;
  chatWallpaper?: string;
  fontPreference?: 'cairo' | 'tajawal' | 'amiri';
  muteJoinNotices?: boolean;
  dataSaverMode?: boolean;
  notificationBgPreset?: string;
}

export async function saveUserThemeSettings(uid: string, settings: UserThemeSettings): Promise<void> {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid || cleanUid.includes('/')) {
    throw new Error('معرّف المستخدم غير صالح لحفظ الإعدادات');
  }

  const cleanSettings = Object.fromEntries(
    Object.entries(settings).filter(([, value]) => value !== undefined)
  ) as UserThemeSettings;
  const errors: unknown[] = [];
  let firestoreSettingsSaved = false;
  let firestoreProfileSaved = false;
  let realtimeSettingsSaved = false;
  let realtimeProfileSaved = false;
  const payload = { ...cleanSettings, updatedAt: Date.now() };

  if (db && !isFirestoreQuotaExceeded) {
    try {
      await setDoc(
        doc(db, 'users', cleanUid, 'settings', 'theme'),
        { ...cleanSettings, updatedAt: serverTimestamp() },
        { merge: true }
      );
      firestoreSettingsSaved = true;
    } catch (error) {
      errors.push(error);
      console.warn('Firestore theme settings save failed:', error);
    }
    try {
      // The main user document is observed by subscribeToUserProfile across active app sessions.
      await setDoc(doc(db, 'users', cleanUid), payload, { merge: true });
      firestoreProfileSaved = true;
    } catch (error) {
      errors.push(error);
      console.warn('Firestore live profile theme mirror failed:', error);
    }
  }

  if (rtdb) {
    try {
      await set(ref(rtdb, `users/${cleanUid}/settings/theme`), payload);
      realtimeSettingsSaved = true;
    } catch (error) {
      errors.push(error);
      console.warn('RTDB theme settings save failed:', error);
    }
    try {
      await update(ref(rtdb, `users/${cleanUid}/live_profile`), payload);
      realtimeProfileSaved = true;
    } catch (error) {
      errors.push(error);
      console.warn('RTDB live profile theme mirror failed:', error);
    }
  }

  if (!firestoreSettingsSaved && !firestoreProfileSaved && !realtimeSettingsSaved && !realtimeProfileSaved) {
    throw errors[0] || new Error('تعذر حفظ الإعدادات على Firebase');
  }

  // Keep the local copy strictly as a cache after the server confirms a write.
  try {
    localStorage.setItem(`shat_masr_theme_settings_${cleanUid}`, JSON.stringify(cleanSettings));
  } catch {}
}

export async function loadUserThemeSettings(uid: string): Promise<UserThemeSettings | null> {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid) return null;

  if (db && !isFirestoreQuotaExceeded) {
    try {
      const snap = await getDoc(doc(db, 'users', cleanUid, 'settings', 'theme'));
      if (snap.exists()) return snap.data() as UserThemeSettings;
    } catch (error) {
      console.warn('Firestore theme settings read failed:', error);
    }
  }

  if (rtdb) {
    try {
      const snap = await get(ref(rtdb, `users/${cleanUid}/settings/theme`));
      const value = snap.val();
      if (value && typeof value === 'object') {
        const { updatedAt: _updatedAt, ...settings } = value;
        try {
          localStorage.setItem(`shat_masr_theme_settings_${cleanUid}`, JSON.stringify(settings));
        } catch {}
        return settings as UserThemeSettings;
      }
    } catch (error) {
      console.warn('RTDB theme settings read failed:', error);
    }
  }

  // Last-resort offline cache; it is never treated as a successful remote save.
  try {
    const raw = localStorage.getItem(`shat_masr_theme_settings_${cleanUid}`);
    return raw ? (JSON.parse(raw) as UserThemeSettings) : null;
  } catch {
    return null;
  }
}

export interface RemoteVersionConfig {
  app_version?: string;
  version?: string;
  force_update?: boolean;
  notifications_enabled?: boolean;
  message?: string;
}

export function subscribeToRemoteAppVersion(
  onVersion: (cfg: { latestVersion: string; forceUpdate: boolean; notificationsEnabled: boolean; message: string }) => void
): () => void {
  if (!db || isFirestoreQuotaExceeded) return () => {};
  let unsubConfig: (() => void) | null = null;
  try {
    unsubConfig = onSnapshot(
      doc(db, 'config', 'app_version'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as RemoteVersionConfig;
          const latestVersion = String(data.app_version || data.version || CLIENT_APP_VERSION);
          onVersion({
            latestVersion,
            forceUpdate: Boolean(data.force_update),
            notificationsEnabled: data.notifications_enabled !== false,
            message: data.message || 'يوجد تحديث جديد - اضغط للتحديث'
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'config/app_version')
    );
  } catch {}
  return () => {
    if (unsubConfig) unsubConfig();
  };
}

export async function setRemoteUpdateNotificationsEnabled(enabled: boolean): Promise<void> {
  if (!db) return;
  try {
    await setDoc(
      doc(db, 'config', 'app_version'),
      { notifications_enabled: enabled, updatedAt: Date.now() },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'config/app_version');
  }
}

// 29. STORIES BAR (24-HOUR TTL)
const LOCAL_STORIES_KEY = 'shat_masr_stories_v1';
const DELETED_STORIES_KEY = 'shat_masr_deleted_stories_v1';

export function subscribeToActiveStories(onUpdate: (stories: StoryItem[]) => void): () => void {
  let rtdbStoryStats: Record<string, any> = {};
  const localStoriesMap = new Map<string, StoryItem>();
  const apiStoriesMap = new Map<string, StoryItem>();
  const allowedStoryIds = new Set<string>();
  const currentStoryViewerId = String(auth?.currentUser?.uid || '');
  const wsStoriesMap = new Map<string, StoryItem>();
  const rtdbFeedMap = new Map<string, StoryItem>();
  const fsStoriesMap = new Map<string, StoryItem>();
  let disposed = false;

  const mergeStoryWithStats = (s: StoryItem): StoryItem => {
    const st = rtdbStoryStats[s.id];
    if (!st || typeof st !== 'object') return s;
    const likedBy = Array.isArray(st.likedBy) ? st.likedBy : (s.likedBy || []);
    const likedUsers = st.likedUsers && typeof st.likedUsers === 'object' ? st.likedUsers : (s.likedUsers || {});
    const likesCount = typeof st.likesCount === 'number' ? st.likesCount : likedBy.length;
    const commentsCount = Math.max(Number(s.commentsCount) || 0, Number(st.commentsCount) || 0);
    const mergedViewers = {
      ...(s.viewers && typeof s.viewers === 'object' ? s.viewers : {}),
      ...(st.viewers && typeof st.viewers === 'object' ? st.viewers : {}),
    };
    const viewsCount = Math.max(
      Number(s.viewsCount) || 0,
      Number(st.viewsCount) || 0,
      Object.keys(mergedViewers).length
    );
    return {
      ...s,
      likedBy,
      likedUsers,
      likesCount,
      commentsCount,
      viewers: mergedViewers,
      viewsCount,
    };
  };

  const emitMerged = () => {
    if (disposed) return;
    const now = getServerNowMs();
    const deleted = readDeletedIdsStorage(DELETED_STORIES_KEY);
    const merged = new Map<string, StoryItem>();
    [localStoriesMap, apiStoriesMap, wsStoriesMap, rtdbFeedMap, fsStoriesMap].forEach((src) => {
      src.forEach((s, id) => {
        const ownerId = String(s?.userId || (s as any)?.ownerId || (s as any)?.authorId || '');
        if (!s || !id || deleted.has(id) || (ownerId !== currentStoryViewerId && !allowedStoryIds.has(id))) return;
        const expiresAt = typeof s.expiresAt === 'number' ? s.expiresAt : ((s.createdAt || now) + STORY_TTL_MS);
        if (expiresAt <= now) return;
        const prev = merged.get(id);
        merged.set(id, {
          ...(prev || {}),
          ...s,
          expiresAt,
          commentsCount: Math.max(Number(prev?.commentsCount) || 0, Number(s.commentsCount) || 0),
          viewsCount: Math.max(Number(prev?.viewsCount) || 0, Number(s.viewsCount) || 0),
        });
      });
    });

    const valid = Array.from(merged.values())
      .map(mergeStoryWithStats)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    try {
      localStorage.setItem(LOCAL_STORIES_KEY, JSON.stringify(valid.slice(0, 50)));
    } catch {}
    onUpdate(valid);
  };

  try {
    const raw = localStorage.getItem(LOCAL_STORIES_KEY);
    const parsed: StoryItem[] = raw ? JSON.parse(raw) : [];
    parsed.forEach((s) => {
      if (s?.id && String(s.userId || (s as any).ownerId || (s as any).authorId || '') === currentStoryViewerId) {
        allowedStoryIds.add(s.id);
        localStoriesMap.set(s.id, s);
      }
    });
  } catch {}
  emitMerged();

  fetchWithFirebaseAuth('/api/stories')
    .then((r) => (r.ok ? r.json() : null))
    .then((res) => {
      if (res?.ok && Array.isArray(res.stories)) {
        apiStoriesMap.clear();
        res.stories.forEach((s: StoryItem) => {
          if (s?.id) {
            allowedStoryIds.add(s.id);
            apiStoriesMap.set(s.id, s);
          }
        });
        for (const [id, story] of localStoriesMap) {
          if (String(story.userId || (story as any).ownerId || (story as any).authorId || '') !== currentStoryViewerId && !allowedStoryIds.has(id)) localStoriesMap.delete(id);
        }
        emitMerged();
      }
    })
    .catch(() => {});

  const unsubSocket = realtimeSocket.subscribeToStoriesUpdates((story) => {
    if (story?.id) {
      allowedStoryIds.add(story.id);
      wsStoriesMap.set(story.id, story);
      emitMerged();
    }
  });

  let unsubRtdbFeed: (() => void) | null = null;
  let unsubRtdbStats: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdbFeed = onValue(
        ref(rtdb, 'app_config/stories_feed'),
        (snap) => {
          rtdbFeedMap.clear();
          const val = snap.val();
          const now = getServerNowMs();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([id, raw]: [string, any]) => {
              if (!raw || typeof raw !== 'object') return;
              const createdAt = resolveTimestampMs(raw.createdAt) ?? now;
              const expiresAt = resolveTimestampMs(raw.expiresAt) ?? (createdAt + STORY_TTL_MS);
              if (expiresAt <= now) {
                set(ref(rtdb!, `app_config/stories_feed/${id}`), null).catch(() => {});
                return;
              }
              allowedStoryIds.add(id);
              rtdbFeedMap.set(id, {
                id,
                ...raw,
                createdAt,
                expiresAt,
              } as StoryItem);
            });
          }
          emitMerged();
        },
        () => {}
      );
    } catch {}
    try {
      unsubRtdbStats = onValue(
        ref(rtdb, 'app_config/story_stats'),
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            rtdbStoryStats = val;
            emitMerged();
          }
        },
        () => {}
      );
    } catch {}
  }

  let unsubFs: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const q = query(collection(db, 'stories'), orderBy('createdAt', 'desc'), limit(25));
      unsubFs = onSnapshot(
        q,
        (snap) => {
          if (snap.metadata?.fromCache && snap.empty && (fsStoriesMap.size > 0 || rtdbFeedMap.size > 0)) {
            return;
          }
          fsStoriesMap.clear();
          snap.docs.forEach((d) => {
            const data = d.data() as any;
            const createdAt = resolveTimestampMs(data.createdAt) ?? getServerNowMs();
            const expiresAt = resolveTimestampMs(data.expiresAt) ?? (createdAt + STORY_TTL_MS);
            allowedStoryIds.add(d.id);
            fsStoriesMap.set(d.id, {
              id: d.id,
              ...data,
              createdAt,
              expiresAt,
            } as StoryItem);
          });
          emitMerged();
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'stories');
          emitMerged();
        }
      );
    } catch {}
  }

  const handleBus = (e: MessageEvent) => {
    if (e.data?.type === 'STORIES_CHANGED') {
      try {
        const raw = localStorage.getItem(LOCAL_STORIES_KEY);
        const parsed: StoryItem[] = raw ? JSON.parse(raw) : [];
        localStoriesMap.clear();
        parsed.forEach((s) => {
          if (s?.id && String(s.userId || (s as any).ownerId || (s as any).authorId || '') === currentStoryViewerId) {
            allowedStoryIds.add(s.id);
            localStoriesMap.set(s.id, s);
          }
        });
      } catch {}
      emitMerged();
    }
  };
  const handleLocalSync = (e: Event) => {
    if ((e as CustomEvent)?.detail?.type === 'STORIES_CHANGED') {
      handleBus({ data: { type: 'STORIES_CHANGED' } } as MessageEvent);
    }
  };
  liveChatBus?.addEventListener('message', handleBus);
  if (typeof window !== 'undefined') {
    window.addEventListener('shat_masr_sync_event', handleLocalSync);
  }

  return () => {
    disposed = true;
    if (unsubFs) unsubFs();
    if (unsubRtdbFeed) unsubRtdbFeed();
    if (unsubRtdbStats) unsubRtdbStats();
    unsubSocket();
    liveChatBus?.removeEventListener('message', handleBus);
    if (typeof window !== 'undefined') {
      window.removeEventListener('shat_masr_sync_event', handleLocalSync);
    }
  };
}

export async function createStory(
  user: User,
  payload: {
    mediaType: 'image' | 'text';
    imageUrl?: string;
    caption: string;
    bgGradient?: string;
    musicTrackId?: string;
    musicUrl?: string;
    musicTitle?: string;
  }
): Promise<StoryItem> {
  const now = getServerNowMs();
  const id = `story_${now}_${Math.random().toString(36).slice(2, 7)}`;
  const cleanCaption = payload.caption.trim().slice(0, 400);
  const story: StoryItem = {
    id,
    userId: user.id,
    userName: (user.name || 'عضو شات مصر').slice(0, 120),
    userAvatar: user.avatar || '',
    userRole: user.role,
    userVipBadge: user.vipBadge || '',
    userVerified: Boolean(user.verified || user.role === 'owner'),
    mediaType: payload.mediaType,
    ...(payload.imageUrl ? { imageUrl: payload.imageUrl } : {}),
    caption: cleanCaption,
    bgGradient: payload.bgGradient || 'from-indigo-600 via-purple-600 to-fuchsia-600',
    ...(payload.musicTrackId ? { musicTrackId: payload.musicTrackId } : {}),
    ...(payload.musicUrl ? { musicUrl: payload.musicUrl } : {}),
    ...(payload.musicTitle ? { musicTitle: payload.musicTitle } : {}),
    createdAt: now,
    expiresAt: now + 24 * 60 * 60 * 1000,
    likedBy: [],
    likesCount: 0,
    commentsCount: 0,
    viewsCount: 0,
    viewers: {}
  };

  try {
    const raw = localStorage.getItem(LOCAL_STORIES_KEY);
    const list: StoryItem[] = raw ? JSON.parse(raw) : [];
    list.unshift(story);
    localStorage.setItem(LOCAL_STORIES_KEY, JSON.stringify(list.slice(0, 50)));
  } catch {}
  liveChatBus?.postMessage({ type: 'STORIES_CHANGED' });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'STORIES_CHANGED' } }));
  }

  // Write to Firebase RTDB `app_config/stories_feed` for universal real-time sync to all users
  if (rtdb) {
    try {
      await set(ref(rtdb, `app_config/stories_feed/${id}`), story);
    } catch {}
  }

  fetchWithFirebaseAuth('/api/stories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ story })
  }).catch(() => {});

  if (db && !isFirestoreQuotaExceeded) {
    try {
      await setDoc(doc(db, 'stories', id), story);
    } catch (err) {
      console.warn('Firestore story write notice:', err);
    }
  }
  recordMyContentArchive(user.id, 'story', {
    id,
    title: cleanCaption || (payload.mediaType === 'image' ? 'قصة مصورة' : 'قصة جديدة'),
    imageUrl: payload.imageUrl || '',
    createdAt: now,
    expiresAt: now + STORY_TTL_MS,
  }).catch(() => {});

  return story;
}

export async function markStoryViewed(storyId: string, viewer: User): Promise<void> {
  if (!storyId || !viewer?.id) return;
  const viewerEntry = {
    id: viewer.id,
    userId: viewer.id,
    name: viewer.name || 'عضو شات مصر',
    avatar: viewer.avatar || '',
    viewedAt: Date.now()
  };

  let shouldSkipRemote = false;
  try {
    const raw = localStorage.getItem(LOCAL_STORIES_KEY);
    if (raw) {
      const list: StoryItem[] = JSON.parse(raw);
      const updated = list.map((s) => {
        if (s.id !== storyId) return s;
        if (s.userId === viewer.id) {
          shouldSkipRemote = true;
          return s;
        }
        const prevViewers = s.viewers || {};
        if (prevViewers[viewer.id]) {
          shouldSkipRemote = true;
          return s;
        }
        const nextViewers = { ...prevViewers, [viewer.id]: viewerEntry };
        return {
          ...s,
          viewers: nextViewers,
          viewsCount: Math.max((s.viewsCount || 0) + 1, Object.keys(nextViewers).length)
        };
      });
      localStorage.setItem(LOCAL_STORIES_KEY, JSON.stringify(updated));
    }
  } catch {}

  if (shouldSkipRemote) return;

  if (rtdb) {
    rtdbRunTransaction(ref(rtdb, `app_config/story_stats/${storyId}`), (cur: any) => {
      const prev = cur && typeof cur === 'object' ? cur : {};
      const prevViewers = prev.viewers && typeof prev.viewers === 'object' ? prev.viewers : {};
      if (prevViewers[viewer.id]) return prev;
      const nextViewers = { ...prevViewers, [viewer.id]: viewerEntry };
      return {
        ...prev,
        viewers: nextViewers,
        viewsCount: Math.max(Number(prev.viewsCount) || 0, Object.keys(nextViewers).length),
      };
    }).catch(() => {});
  }

  if (db) {
    try {
      const storyRef = doc(db, 'stories', storyId);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(storyRef);
        if (!snap.exists()) return;
        const data = snap.data() as any;
        if (data.userId === viewer.id) return;
        const currentViewers = (data.viewers && typeof data.viewers === 'object' ? data.viewers : {}) as Record<string, any>;
        if (currentViewers[viewer.id]) return;
        const nextCount = Math.max(Number(data.viewsCount) || 0, Object.keys(currentViewers).length) + 1;
        tx.update(storyRef, {
          [`viewers.${viewer.id}`]: viewerEntry,
          viewsCount: nextCount
        });
      });
    } catch {}
  }
}

export async function toggleStoryLike(
  storyId: string,
  user: User,
  storyOwnerId?: string,
  wasLikedHint?: boolean
): Promise<void> {
  if (!storyId || !user?.id) return;
  let currentlyLiked = Boolean(wasLikedHint);
  let resolvedOwnerId = storyOwnerId || '';

  const likerSummary: ForumLikeUserSummary = {
    id: user.id,
    name: user.name || 'عضو شات مصر',
    avatar: user.avatar || '',
    countryFlag: user.countryFlag || '🇪🇬',
    role: user.role || 'member',
    vipBadge: user.vipBadge || '',
    gender: user.gender || 'male',
  };

  let nextLikedIdsSnapshot: string[] | null = null;
  let nextLikedUsersSnapshot: Record<string, any> | null = null;

  try {
    const raw = localStorage.getItem(LOCAL_STORIES_KEY);
    if (raw) {
      const list: StoryItem[] = JSON.parse(raw);
      const updated = list.map((s) => {
        if (s.id !== storyId) return s;
        if (!resolvedOwnerId && s.userId) resolvedOwnerId = s.userId;
        const likedSet = new Set(s.likedBy || []);
        const nextLikedUsers = { ...(s.likedUsers || {}) };
        currentlyLiked = likedSet.has(user.id);
        if (currentlyLiked) {
          likedSet.delete(user.id);
          delete nextLikedUsers[user.id];
        } else {
          likedSet.add(user.id);
          nextLikedUsers[user.id] = likerSummary;
        }
        const likedBy = Array.from(likedSet);
        nextLikedIdsSnapshot = likedBy;
        nextLikedUsersSnapshot = nextLikedUsers;
        return { ...s, likedBy, likedUsers: nextLikedUsers, likesCount: likedBy.length };
      });
      localStorage.setItem(LOCAL_STORIES_KEY, JSON.stringify(updated));
      liveChatBus?.postMessage({ type: 'STORIES_CHANGED' });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'STORIES_CHANGED' } }));
      }
    }
  } catch {}

  let addedLike = !currentlyLiked;
  if (db) {
    try {
      const storyRef = doc(db, 'stories', storyId);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(storyRef);
        if (!snap.exists()) return;
        const data = snap.data() as any;
        const ownerCandidate = data.userId || data.ownerId || data.authorId;
        if (ownerCandidate) resolvedOwnerId = String(ownerCandidate);
        const prevLiked: string[] = Array.isArray(data.likedBy) ? data.likedBy : [];
        const hasLiked = prevLiked.includes(user.id);
        addedLike = !hasLiked;
        const nextLiked = hasLiked
          ? prevLiked.filter((id) => id !== user.id)
          : [...prevLiked, user.id];
        const prevLikedUsers = (data.likedUsers && typeof data.likedUsers === 'object' ? { ...data.likedUsers } : {}) as Record<string, any>;
        if (hasLiked) {
          delete prevLikedUsers[user.id];
        } else {
          prevLikedUsers[user.id] = likerSummary;
        }
        nextLikedIdsSnapshot = nextLiked;
        nextLikedUsersSnapshot = prevLikedUsers;
        tx.update(storyRef, {
          likedBy: nextLiked,
          likedUsers: prevLikedUsers,
          likesCount: nextLiked.length
        });
      });
    } catch {}
  }

  if (rtdb) {
    rtdbRunTransaction(ref(rtdb, `app_config/story_stats/${storyId}`), (cur: any) => {
      const prev = cur && typeof cur === 'object' ? cur : {};
      const likedBy = nextLikedIdsSnapshot ?? (Array.isArray(prev.likedBy) ? [...prev.likedBy] : []);
      if (!nextLikedIdsSnapshot) {
        const idx = likedBy.indexOf(user.id);
        if (addedLike && idx === -1) likedBy.push(user.id);
        if (!addedLike && idx >= 0) likedBy.splice(idx, 1);
      }
      const likedUsers = nextLikedUsersSnapshot ?? { ...(prev.likedUsers || {}) };
      if (!nextLikedUsersSnapshot) {
        if (addedLike) likedUsers[user.id] = likerSummary;
        else delete likedUsers[user.id];
      }
      return {
        ...prev,
        likedBy,
        likedUsers,
        likesCount: likedBy.length,
        updatedAt: getServerNowMs(),
      };
    }).catch(() => {});
  }

  if (!resolvedOwnerId && rtdb) {
    try {
      const feedSnap = await get(ref(rtdb, `app_config/stories_feed/${storyId}`));
      if (feedSnap.exists()) {
        const sData = feedSnap.val() || {};
        const ownerCandidate = sData.userId || sData.ownerId || sData.authorId;
        if (ownerCandidate) resolvedOwnerId = String(ownerCandidate);
      }
    } catch {}
  }

  if (addedLike && resolvedOwnerId && resolvedOwnerId !== user.id) {
    sendUserRealtimeNotification({
      targetUserId: resolvedOwnerId,
      actorId: user.id,
      actorName: user.name || 'عضو شات مصر',
      actorAvatar: user.avatar || '',
      kind: 'story_like',
      message: `أعجب ${user.name || 'عضو شات مصر'} بقصتك`,
      refId: storyId,
      dedupeKey: `like_story_${user.id}_${storyId}`
    }).catch(() => {});
  }
}

export function subscribeToStoryComments(
  storyId: string,
  onUpdate: (comments: StoryComment[]) => void
): () => void {
  if (!storyId) return () => {};
  const localKey = `shat_masr_story_comments_${storyId}`;
  const readLocal = (): StoryComment[] => {
    try {
      const raw = localStorage.getItem(localKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  };

  const commentsMap = new Map<string, StoryComment>();
  readLocal().forEach((c) => {
    if (c?.id) commentsMap.set(c.id, c);
  });

  const emitComments = (persist = false) => {
    const next = Array.from(commentsMap.values()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    if (persist) {
      try {
        localStorage.setItem(localKey, JSON.stringify(next));
      } catch {}
    }
    onUpdate(next);
  };

  if (commentsMap.size > 0) emitComments(false);

  fetchWithFirebaseAuth(`/api/stories/${encodeURIComponent(storyId)}/comments`)
    .then((r) => (r.ok ? r.json() : null))
    .then((res) => {
      if (res?.ok && Array.isArray(res.comments) && res.comments.length > 0) {
        res.comments.forEach((c: StoryComment) => c?.id && commentsMap.set(c.id, c));
        emitComments(true);
      }
    })
    .catch(() => {});

  // RTDB live comments listener under rule-permitted `messages/story_{storyId}`
  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      const commentsQ = rtdbQuery(ref(rtdb, `messages/story_${storyId}`), orderByChild('timestamp'), limitToLast(80));
      unsubRtdb = onValue(
        commentsQ,
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([cid, raw]: [string, any]) => {
              if (!raw || typeof raw !== 'object') return;
              const id = String(raw.id || cid);
              const createdAt = resolveTimestampMs(raw.timestamp ?? raw.createdAt) ?? Date.now();
              commentsMap.set(id, {
                id,
                storyId,
                authorId: String(raw.authorId || raw.senderId || ''),
                authorName: String(raw.authorName || raw.senderName || 'عضو شات مصر'),
                authorAvatar: String(raw.authorAvatar || ''),
                authorRole: raw.authorRole || 'member',
                authorVipBadge: raw.authorVipBadge || '',
                authorVerified: Boolean(raw.authorVerified),
                text: String(raw.text || raw.content || ''),
                createdAt,
              });
            });
            emitComments(true);
          }
        },
        () => {}
      );
    } catch {}
  }

  const handleBus = (e: MessageEvent) => {
    if (e.data?.type === 'STORY_COMMENTS_CHANGED' && e.data?.storyId === storyId) {
      readLocal().forEach((c) => c?.id && commentsMap.set(c.id, c));
      emitComments(false);
    }
  };
  const handleCustomSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (detail?.type === 'STORY_COMMENTS_CHANGED' && detail?.storyId === storyId) {
      readLocal().forEach((c) => c?.id && commentsMap.set(c.id, c));
      emitComments(false);
    }
  };
  liveChatBus?.addEventListener('message', handleBus);
  if (typeof window !== 'undefined') {
    window.addEventListener('shat_masr_sync_event', handleCustomSync);
  }

  return () => {
    if (unsubRtdb) unsubRtdb();
    liveChatBus?.removeEventListener('message', handleBus);
    if (typeof window !== 'undefined') {
      window.removeEventListener('shat_masr_sync_event', handleCustomSync);
    }
  };
}

export async function addStoryComment(
  storyId: string,
  user: User,
  text: string,
  storyOwnerId?: string
): Promise<StoryComment | null> {
  const cleanText = (text || '').trim().slice(0, 1200);
  if (!storyId || !user?.id || !cleanText) return null;
  let resolvedOwnerId = storyOwnerId || '';
  const now = getServerNowMs();
  const id = `scmt_${now}_${Math.random().toString(36).substring(2, 6)}`;
  const comment: StoryComment = {
    id,
    storyId,
    authorId: user.id,
    authorName: (user.name || 'عضو شات مصر').slice(0, 120),
    authorAvatar: user.avatar || '',
    authorRole: user.role || 'member',
    authorVipBadge: user.vipBadge || '',
    authorVerified: Boolean(user.verified || user.role === 'owner'),
    text: cleanText,
    createdAt: now
  };

  try {
    const raw = localStorage.getItem(LOCAL_STORIES_KEY);
    if (raw) {
      const list: StoryItem[] = JSON.parse(raw);
      const updated = list.map((s) => {
        if (s.id !== storyId) return s;
        if (s.userId && !resolvedOwnerId) resolvedOwnerId = s.userId;
        return { ...s, commentsCount: (s.commentsCount || 0) + 1 };
      });
      localStorage.setItem(LOCAL_STORIES_KEY, JSON.stringify(updated));
      liveChatBus?.postMessage({ type: 'STORIES_CHANGED' });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'STORIES_CHANGED' } }));
      }
    }
  } catch {}

  const localKey = `shat_masr_story_comments_${storyId}`;
  try {
    const rawComments = localStorage.getItem(localKey);
    const list: StoryComment[] = rawComments ? JSON.parse(rawComments) : [];
    list.push(comment);
    localStorage.setItem(localKey, JSON.stringify(list));
    liveChatBus?.postMessage({ type: 'STORY_COMMENTS_CHANGED', storyId });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'STORY_COMMENTS_CHANGED', storyId } }));
    }
  } catch {}

  fetchWithFirebaseAuth(`/api/stories/${encodeURIComponent(storyId)}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ comment })
  }).catch(() => {});

  if (rtdb) {
    set(ref(rtdb, `messages/story_${storyId}/${id}`), {
      ...comment,
      id,
      senderId: user.id,
      timestamp: now,
      createdAt: now,
      text: cleanText.slice(0, 4000),
    }).catch(() => {});

    rtdbRunTransaction(ref(rtdb, `app_config/story_stats/${storyId}/commentsCount`), (cur) => (Number(cur) || 0) + 1)
      .catch(() => {});
  }

  if (!resolvedOwnerId && rtdb) {
    try {
      const feedSnap = await get(ref(rtdb, `app_config/stories_feed/${storyId}`));
      if (feedSnap.exists()) {
        const sData = feedSnap.val() || {};
        const ownerCandidate = sData.userId || sData.ownerId || sData.authorId;
        if (ownerCandidate) resolvedOwnerId = String(ownerCandidate);
      }
    } catch {}
  }

  if (db && !isFirestoreQuotaExceeded) {
    try {
      if (!resolvedOwnerId) {
        const storySnap = await getDoc(doc(db, 'stories', storyId)).catch(() => null);
        if (storySnap?.exists()) {
          const data = storySnap.data() as any;
          const ownerCandidate = data?.userId || data?.ownerId || data?.authorId;
          if (ownerCandidate) resolvedOwnerId = String(ownerCandidate);
        }
      }
      await updateDoc(doc(db, 'stories', storyId), {
        commentsCount: increment(1)
      }).catch(() => {});
    } catch {}
  }

  if (resolvedOwnerId && resolvedOwnerId !== user.id) {
    sendUserRealtimeNotification({
      targetUserId: resolvedOwnerId,
      actorId: user.id,
      actorName: user.name || 'عضو شات مصر',
      actorAvatar: user.avatar || '',
      kind: 'story_comment',
      message: `علق ${user.name || 'عضو شات مصر'} على قصتك`,
      refId: storyId,
      dedupeKey: `comment_story_${id}`
    }).catch(() => {});
  }

  return comment;
}

export async function deleteStory(storyId: string): Promise<void> {
  if (!storyId) return;
  persistDeletedIdStorage(DELETED_STORIES_KEY, storyId);
  try {
    const raw = localStorage.getItem(LOCAL_STORIES_KEY);
    if (raw) {
      const list: StoryItem[] = JSON.parse(raw);
      localStorage.setItem(LOCAL_STORIES_KEY, JSON.stringify(list.filter((s) => s.id !== storyId)));
    }
  } catch {}
  liveChatBus?.postMessage({ type: 'STORIES_CHANGED' });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'STORIES_CHANGED' } }));
  }

  if (rtdb) {
    set(ref(rtdb, `app_config/stories_feed/${storyId}`), null).catch(() => {});
    set(ref(rtdb, `app_config/story_stats/${storyId}`), null).catch(() => {});
  }
  fetchWithFirebaseAuth(`/api/stories/${encodeURIComponent(storyId)}`, { method: 'DELETE' }).catch(() => {});
  if (db) {
    try {
      const viewersSnap = await getDocs(collection(db, 'stories', storyId, 'viewers')).catch(() => null);
      if (viewersSnap && !viewersSnap.empty) {
        await Promise.all(viewersSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
      }
      await deleteDoc(doc(db, 'stories', storyId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `stories/${storyId}`);
    }
  }
  markMyContentArchiveDeleted('story', storyId).catch(() => {});
}

export interface ProfileVisitorItem {
  id: string;
  visitorId: string;
  visitorName: string;
  visitorAvatar: string;
  visitorRole?: string;
  visitedAt: number;
}

const LOCAL_VISITORS_PREFIX = 'shat_masr_profile_visitors_';

export async function recordProfileVisit(
  targetUserId: string,
  visitorOrId: User | string
): Promise<void> {
  const visitorObj = typeof visitorOrId === 'string' ? null : visitorOrId;
  const visitorId = typeof visitorOrId === 'string' ? visitorOrId : visitorOrId?.id;
  if (!targetUserId || !visitorId || targetUserId === visitorId) return;

  const entry: ProfileVisitorItem = {
    id: visitorId,
    visitorId,
    visitorName: visitorObj?.name || 'عضو شات مصر',
    visitorAvatar: visitorObj?.avatar || '',
    visitorRole: visitorObj?.role || 'member',
    visitedAt: Date.now(),
  };

  try {
    const localKey = `${LOCAL_VISITORS_PREFIX}${targetUserId}`;
    const raw = localStorage.getItem(localKey);
    const list: ProfileVisitorItem[] = raw ? JSON.parse(raw) : [];
    const next = [entry, ...list.filter((v) => v.visitorId !== visitorId)].slice(0, 40);
    localStorage.setItem(localKey, JSON.stringify(next));
  } catch {}

  const sessionKey = `shatmasr_visited_profile_${visitorId}_${targetUserId}`;
  let alreadyCountedThisSession = false;
  try {
    if (sessionStorage.getItem(sessionKey) === '1') {
      alreadyCountedThisSession = true;
    } else {
      sessionStorage.setItem(sessionKey, '1');
    }
  } catch {}

  if (db) {
    try {
      await setDoc(
        doc(db, 'users', targetUserId, 'profile_visitors', visitorId),
        entry,
        { merge: true }
      );
      if (!alreadyCountedThisSession) {
        await setDoc(
          doc(db, 'users', targetUserId),
          { profileVisitsCount: increment(1) },
          { merge: true }
        );
      }
    } catch {}
  }
}

export function subscribeToProfileVisitors(
  userId: string,
  onUpdate: (visitors: ProfileVisitorItem[]) => void
): () => void {
  if (!userId) return () => {};
  const localKey = `${LOCAL_VISITORS_PREFIX}${userId}`;
  const readLocal = (): ProfileVisitorItem[] => {
    try {
      const raw = localStorage.getItem(localKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.sort((a: ProfileVisitorItem, b: ProfileVisitorItem) => (b.visitedAt || 0) - (a.visitedAt || 0))
        : [];
    } catch {
      return [];
    }
  };
  onUpdate(readLocal());

  let unsubFs: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const q = query(
        collection(db, 'users', userId, 'profile_visitors'),
        orderBy('visitedAt', 'desc'),
        limit(40)
      );
      unsubFs = onSnapshot(
        q,
        (snap) => {
          const list: ProfileVisitorItem[] = snap.docs.map((d) => {
            const data = d.data() as any;
            return {
              id: d.id,
              visitorId: data.visitorId || d.id,
              visitorName: data.visitorName || 'عضو شات مصر',
              visitorAvatar: data.visitorAvatar || '',
              visitorRole: data.visitorRole || 'member',
              visitedAt: resolveTimestampMs(data.visitedAt) ?? Date.now(),
            };
          });
          try {
            localStorage.setItem(localKey, JSON.stringify(list));
          } catch {}
          onUpdate(list);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `users/${userId}/profile_visitors`);
        }
      );
    } catch {}
  }

  return () => {
    if (unsubFs) unsubFs();
  };
}

export function subscribeToProfileVisitsCount(
  userId: string,
  onCount: (count: number) => void
): () => void {
  if (!userId || !db || isFirestoreQuotaExceeded) return () => {};
  try {
    return onSnapshot(
      doc(db, 'users', userId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as any;
          const cnt = Number(data?.profileVisitsCount);
          if (Number.isFinite(cnt) && cnt >= 0) {
            onCount(cnt);
          }
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${userId}/profileVisitsCount`);
      }
    );
  } catch {
    return () => {};
  }
}

export async function grantUserXp(
  userId: string,
  xpDelta: number,
  currentXp: number = 0
): Promise<{ nextXp: number; nextLevel: number; leveledUp: boolean }> {
  const prevLevel = Math.max(1, Math.floor((currentXp || 0) / 100) + 1);
  const nextXp = (currentXp || 0) + xpDelta;
  const nextLevel = Math.max(1, Math.floor(nextXp / 100) + 1);
  const leveledUp = nextLevel > prevLevel;

  if (db && userId) {
    setDoc(
      doc(db, 'users', userId),
      { xp: nextXp, level: nextLevel, updatedAt: serverTimestamp() },
      { merge: true }
    ).catch(() => {});
  }
  return { nextXp, nextLevel, leveledUp };
}

// 30. AUTOMATED DAILY BACKUPS (`backups/{dateKey}` + `/api/backups`)
export async function createDailyBackupSnapshot(
  createdBy: string,
  usersList: User[],
  roomsCount: number = 10,
  postsCount: number = 0,
  notes?: string
): Promise<BackupSnapshot> {
  const dateKey = getTodayKey();
  const sanitizedUsers = usersList.slice(0, 120).map((u) => ({
    id: u.id,
    name: u.name,
    username: u.username,
    role: u.role,
    vipBadge: u.vipBadge,
    verified: Boolean(u.verified),
    coins: u.coins || 0,
    level: u.level || 1,
    badges: u.badges || []
  }));
  const snapshot: BackupSnapshot = {
    id: `bak_${dateKey}`,
    dateKey,
    createdAt: Date.now(),
    createdBy,
    usersCount: usersList.length,
    roomsCount,
    postsCount,
    usersData: sanitizedUsers,
    notes: notes || 'نسخة احتياطية يومية تلقائية للبيانات والرتب والأرصدة'
  };

  try {
    await fetchWithFirebaseAuth('/api/backups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshot)
    }).catch(() => {});
  } catch {}

  if (db) {
    try {
      await setDoc(doc(db, 'backups', dateKey), snapshot, { merge: true });
    } catch {}
  }
  return snapshot;
}

export function subscribeToBackups(onUpdate: (list: BackupSnapshot[]) => void): () => void {
  const map = new Map<string, BackupSnapshot>();
  const emit = () => {
    const sorted = Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    onUpdate(sorted);
  };

  fetchWithFirebaseAuth('/api/backups')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (Array.isArray(d?.backups)) {
        d.backups.forEach((b: BackupSnapshot) => {
          if (b?.dateKey) map.set(b.dateKey, b);
        });
        emit();
      }
    })
    .catch(() => {});

  let unsubFs: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      unsubFs = onSnapshot(
        query(collection(db, 'backups'), orderBy('createdAt', 'desc'), limit(14)),
        (snap) => {
          snap.docs.forEach((d) => {
            const data = d.data() as BackupSnapshot;
            map.set(data.dateKey || d.id, { ...data, id: data.id || d.id });
          });
          emit();
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'backups');
        }
      );
    } catch {}
  }

  return () => {
    if (unsubFs) unsubFs();
  };
}

export async function restoreDailyBackupSnapshot(snapshot: BackupSnapshot): Promise<number> {
  if (!snapshot?.usersData || !Array.isArray(snapshot.usersData)) return 0;
  let restoredCount = 0;
  for (const u of snapshot.usersData) {
    if (!u?.id) continue;
    await adminUpdateUser(u.id, {
      role: u.role,
      vipBadge: u.vipBadge,
      verified: Boolean(u.verified),
      coins: Number(u.coins) || 0,
      level: Number(u.level) || 1,
      badges: Array.isArray(u.badges) ? u.badges : []
    }).catch(() => {});
    restoredCount += 1;
  }
  return restoredCount;
}


// ==========================================
// 20. ROOM PINNED MESSAGE (WebSocket + RTDB + BroadcastChannel)
// ==========================================
export async function setRoomPinnedMessage(
  roomId: string,
  pinnedMessage: PinnedRoomMessage | null
): Promise<void> {
  if (!roomId) return;
  const localKey = `room_pinned_${roomId}`;

  const normalized: PinnedRoomMessage | null =
    pinnedMessage && pinnedMessage.content
      ? {
          id: pinnedMessage.id || `pin_${Date.now()}`,
          senderId: pinnedMessage.senderId,
          senderName: pinnedMessage.senderName || 'المشرف',
          content: pinnedMessage.content,
          pinnedBy: pinnedMessage.pinnedBy || 'المشرف',
          pinnedAt: pinnedMessage.pinnedAt || Date.now()
        }
      : null;

  try {
    if (normalized) {
      localStorage.setItem(localKey, JSON.stringify(normalized));
    } else {
      localStorage.removeItem(localKey);
    }
  } catch {}

  realtimeSocket.setRoomPinnedMessage(roomId, normalized);

  liveChatBus?.postMessage({
    type: 'ROOM_PINNED_MESSAGE_UPDATE',
    roomId,
    pinnedMessage: normalized
  });

  if (rtdb) {
    try {
      const pinRef = ref(rtdb, `rooms_pinned/${roomId}`);
      if (normalized) {
        await set(pinRef, normalized);
      } else {
        await remove(pinRef);
      }
    } catch {}
  }
}

export function subscribeToRoomPinnedMessage(
  roomId: string,
  onUpdate: (pinnedMessage: PinnedRoomMessage | null) => void
): () => void {
  if (!roomId) return () => {};
  const localKey = `room_pinned_${roomId}`;
  let hasRemoteAuthoritativeUpdate = false;

  const saveLocal = (pin: PinnedRoomMessage | null) => {
    try {
      if (pin) {
        localStorage.setItem(localKey, JSON.stringify(pin));
      } else {
        localStorage.removeItem(localKey);
      }
    } catch {}
  };

  // Initial local cache hydration before remote listeners emit
  try {
    const cached = localStorage.getItem(localKey);
    if (cached && !hasRemoteAuthoritativeUpdate) {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.content) {
        onUpdate(parsed);
      }
    }
  } catch {}

  const unsubSocket = realtimeSocket.subscribeToRoomPinnedMessage(roomId, (pin) => {
    hasRemoteAuthoritativeUpdate = true;
    saveLocal(pin);
    onUpdate(pin);
  });

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      const pinRef = ref(rtdb, `rooms_pinned/${roomId}`);
      unsubRtdb = onValue(pinRef, (snapshot) => {
        const val = snapshot.val();
        if (val && typeof val === 'object' && val.content) {
          hasRemoteAuthoritativeUpdate = true;
          const pin = val as PinnedRoomMessage;
          saveLocal(pin);
          onUpdate(pin);
        } else if (hasRemoteAuthoritativeUpdate) {
          // Only clear if RTDB explicitly updates to empty after initial load
          saveLocal(null);
          onUpdate(null);
        }
      });
    } catch {}
  }

  const handleBroadcast = (e: MessageEvent) => {
    if (e.data?.type === 'ROOM_PINNED_MESSAGE_UPDATE' && e.data.roomId === roomId) {
      hasRemoteAuthoritativeUpdate = true;
      const pin = (e.data.pinnedMessage as PinnedRoomMessage | null) || null;
      saveLocal(pin);
      onUpdate(pin);
    }
  };
  liveChatBus?.addEventListener('message', handleBroadcast);

  return () => {
    unsubSocket();
    if (unsubRtdb) unsubRtdb();
    liveChatBus?.removeEventListener('message', handleBroadcast);
  };
}

// ==========================================
// 21. ROOM BACKGROUND THEME (WebSocket + RTDB + BroadcastChannel + localStorage)
// ==========================================
export async function setRoomBackgroundTheme(
  roomId: string,
  backgroundTheme: string
): Promise<void> {
  const cleanRoomId = String(roomId || '').trim();
  if (!cleanRoomId || cleanRoomId.includes('/')) {
    throw new Error('معرّف الغرفة غير صالح');
  }
  if (!rtdb) {
    throw new Error('قاعدة بيانات Firebase Realtime غير متاحة؛ لم يتم حفظ خلفية الغرفة');
  }

  const normalized =
    typeof backgroundTheme === 'string' && backgroundTheme.trim() && backgroundTheme !== 'default'
      ? backgroundTheme.trim()
      : 'default';
  const bgRef = ref(rtdb, `rooms_background/${cleanRoomId}`);

  // Persist first. Broadcast and cache only after Firebase confirms the write.
  if (normalized === 'default') {
    await remove(bgRef);
  } else {
    await set(bgRef, {
      backgroundTheme: normalized,
      updatedAt: Date.now()
    });
  }

  try {
    if (normalized === 'default') localStorage.removeItem(`room_bg_theme_${cleanRoomId}`);
    else localStorage.setItem(`room_bg_theme_${cleanRoomId}`, normalized);
  } catch {}

  realtimeSocket.updateRoomBackground(cleanRoomId, normalized);
  liveChatBus?.postMessage({
    type: 'ROOM_BACKGROUND_UPDATE',
    roomId: cleanRoomId,
    backgroundTheme: normalized
  });
}

export function subscribeToRoomBackgroundTheme(
  roomId: string,
  onUpdate: (backgroundTheme: string) => void
): () => void {
  if (!roomId) return () => {};
  const localKey = `room_bg_theme_${roomId}`;
  let hasRemoteAuthoritativeUpdate = false;

  const saveLocal = (theme: string) => {
    try {
      if (!theme || theme === 'default') {
        localStorage.removeItem(localKey);
      } else {
        localStorage.setItem(localKey, theme);
      }
    } catch {}
  };

  try {
    const cached = localStorage.getItem(localKey);
    if (cached && !hasRemoteAuthoritativeUpdate) {
      onUpdate(cached);
    }
  } catch {}

  const unsubSocket = realtimeSocket.subscribeToRoomBackground(roomId, (theme) => {
    hasRemoteAuthoritativeUpdate = true;
    const normalized = theme || 'default';
    saveLocal(normalized);
    onUpdate(normalized);
  });

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      const bgRef = ref(rtdb, `rooms_background/${roomId}`);
      unsubRtdb = onValue(bgRef, (snapshot) => {
        const val = snapshot.val();
        if (val && typeof val === 'object' && typeof val.backgroundTheme === 'string') {
          hasRemoteAuthoritativeUpdate = true;
          const theme = val.backgroundTheme || 'default';
          saveLocal(theme);
          onUpdate(theme);
        } else if (hasRemoteAuthoritativeUpdate) {
          saveLocal('default');
          onUpdate('default');
        }
      });
    } catch {}
  }

  const handleBroadcast = (e: MessageEvent) => {
    if (e.data?.type === 'ROOM_BACKGROUND_UPDATE' && e.data.roomId === roomId) {
      hasRemoteAuthoritativeUpdate = true;
      const theme = typeof e.data.backgroundTheme === 'string' ? e.data.backgroundTheme : 'default';
      saveLocal(theme);
      onUpdate(theme);
    }
  };
  liveChatBus?.addEventListener('message', handleBroadcast);

  return () => {
    unsubSocket();
    if (unsubRtdb) unsubRtdb();
    liveChatBus?.removeEventListener('message', handleBroadcast);
  };
}

// ==========================================
// 22. PRIVATE MEDIA SHARING (Firebase Storage + Compressed Image Fallback)
// ==========================================
async function compressImageToDataUrl(file: File, maxDim = 900, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas unsupported'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (e) {
        URL.revokeObjectURL(objectUrl);
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image'));
    };
    img.src = objectUrl;
  });
}

function fileBlobToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.readAsDataURL(file);
  });
}

export async function uploadPrivateChatMedia(
  file: File,
  convId: string,
  onProgress?: (pct: number) => void
): Promise<{ url: string; mediaType: 'image' | 'video' }> {
  const isVideo = file.type.startsWith('video/');
  const mediaType: 'image' | 'video' = isVideo ? 'video' : 'image';
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

  // Try Firebase Storage first with cache metadata & resumable progress
  if (storage) {
    try {
      const fileRef = storageRef(storage, `private_media/${convId}/${safeName}`);
      const url = await new Promise<string>((resolve, reject) => {
        const task = uploadBytesResumable(fileRef, file, {
          contentType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
          cacheControl: 'public, max-age=31536000',
        });
        let settled = false;
        const timeoutId = setTimeout(() => {
          if (settled) return;
          settled = true;
          try {
            task.cancel();
          } catch {}
          reject(new Error('Storage upload timeout'));
        }, isVideo ? 20000 : 8000);
        task.on(
          'state_changed',
          (snapshot) => {
            if (onProgress && snapshot.totalBytes > 0) {
              onProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
            }
          },
          (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timeoutId);
            reject(err);
          },
          async () => {
            if (settled) return;
            settled = true;
            clearTimeout(timeoutId);
            try {
              const dl = await getDownloadURL(task.snapshot.ref);
              resolve(dl);
            } catch (e) {
              reject(e);
            }
          }
        );
      });
      return { url, mediaType };
    } catch (storageErr) {
      console.warn('Firebase Storage fallback notice:', storageErr);
    }
  }

  // Fast fallback for images when Storage CORS/rules block: reuse already-compressed Blob directly
  if (!isVideo) {
    const compressedUrl =
      file.size <= 350 * 1024 ? await fileBlobToDataUrl(file) : await compressImageToDataUrl(file);
    if (onProgress) onProgress(100);
    return { url: compressedUrl, mediaType: 'image' };
  }

  throw new Error('تعذر رفع الفيديو: يرجى التأكد من حجم الملف (< 15 ميجا) واتصال الإنترنت.');
}

// ==========================================
// 23. SOCIAL DATING FORUM (`forum_posts` + `comments`)
// ==========================================
const LOCAL_FORUM_KEY = 'shat_masr_forum_posts_v1';
const DELETED_FORUM_KEY = 'shat_masr_deleted_forum_posts_v1';

export function subscribeToForumPosts(
  onUpdate: (posts: ForumPost[]) => void,
  pageLimit: number = 20
): () => void {
  const cleanedForumIds = new Set<string>();
  let rtdbForumStats: Record<string, any> = {};
  const localForumMap = new Map<string, ForumPost>();
  const apiForumMap = new Map<string, ForumPost>();
  const allowedForumIds = new Set<string>();
  const currentForumViewerId = String(auth?.currentUser?.uid || '');
  const wsForumMap = new Map<string, ForumPost>();
  const rtdbFeedMap = new Map<string, ForumPost>();
  const fsForumMap = new Map<string, ForumPost>();
  let disposed = false;

  const isForumPostExpired = (post: { createdAt?: number }, nowTs = getServerNowMs()): boolean => {
    const ts = Number(post?.createdAt) || 0;
    return ts > 0 && nowTs - ts > FORUM_POST_TTL_MS;
  };

  const mergePostWithStats = (p: ForumPost): ForumPost => {
    const st = rtdbForumStats[p.id];
    if (!st || typeof st !== 'object') return p;
    const likedBy = Array.isArray(st.likedBy) ? st.likedBy : (p.likedBy || []);
    const likedUsers = st.likedUsers && typeof st.likedUsers === 'object' ? st.likedUsers : (p.likedUsers || {});
    const likesCount = typeof st.likesCount === 'number' ? st.likesCount : likedBy.length;
    const commentsCount = Math.max(Number(p.commentsCount) || 0, Number(st.commentsCount) || 0);
    const mergedViewers = {
      ...(p.viewers && typeof p.viewers === 'object' ? p.viewers : {}),
      ...(st.viewers && typeof st.viewers === 'object' ? st.viewers : {}),
    };
    const viewedSet = new Set<string>([
      ...(Array.isArray(p.viewedBy) ? p.viewedBy : []),
      ...(Array.isArray(st.viewedBy) ? st.viewedBy : []),
      ...Object.keys(mergedViewers),
    ]);
    const viewsCount = Math.max(
      Number(p.viewsCount) || 0,
      Number(st.viewsCount) || 0,
      viewedSet.size
    );
    const isPinned = typeof st.isPinned === 'boolean' ? st.isPinned : Boolean(p.isPinned);
    return {
      ...p,
      likedBy,
      likedUsers,
      likesCount,
      commentsCount,
      viewedBy: Array.from(viewedSet),
      viewers: mergedViewers,
      viewsCount,
      isPinned,
      ...(typeof st.pinnedAt === 'number' && st.pinnedAt > 0
        ? { pinnedAt: st.pinnedAt }
        : isPinned && p.pinnedAt
        ? { pinnedAt: p.pinnedAt }
        : { pinnedAt: undefined }),
      ...(typeof st.pinnedBy === 'string' && st.pinnedBy
        ? { pinnedBy: st.pinnedBy }
        : isPinned && p.pinnedBy
        ? { pinnedBy: p.pinnedBy }
        : { pinnedBy: undefined }),
    };
  };

  const emitMerged = () => {
    if (disposed) return;
    const deleted = readDeletedIdsStorage(DELETED_FORUM_KEY);
    const nowTs = getServerNowMs();
    const combined = new Map<string, ForumPost>();
    [localForumMap, apiForumMap, wsForumMap, rtdbFeedMap, fsForumMap].forEach((src) => {
      src.forEach((p, id) => {
        if (!p || !id || deleted.has(id) || isForumPostExpired(p, nowTs) ||
            (String(p.authorId || '') !== currentForumViewerId && !allowedForumIds.has(id))) return;
        const prev = combined.get(id);
        combined.set(id, {
          ...(prev || {}),
          ...p,
          commentsCount: Math.max(Number(prev?.commentsCount) || 0, Number(p.commentsCount) || 0),
          viewsCount: Math.max(Number(prev?.viewsCount) || 0, Number(p.viewsCount) || 0),
        });
      });
    });

    const valid = Array.from(combined.values())
      .map(mergePostWithStats)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    try {
      localStorage.setItem(LOCAL_FORUM_KEY, JSON.stringify(valid.slice(0, 150)));
    } catch {}
    onUpdate(valid.slice(0, Math.max(pageLimit, 80)));
  };

  try {
    const raw = localStorage.getItem(LOCAL_FORUM_KEY);
    const parsed: ForumPost[] = raw ? JSON.parse(raw) : [];
    parsed.forEach((p) => {
      if (p?.id && String(p.authorId || '') === currentForumViewerId) {
        allowedForumIds.add(p.id);
        localForumMap.set(p.id, p);
      }
    });
  } catch {}
  emitMerged();

  fetchWithFirebaseAuth('/api/forum/posts')
    .then(r => (r.ok ? r.json() : null))
    .then(res => {
      if (res?.ok && Array.isArray(res.posts)) {
        apiForumMap.clear();
        res.posts.forEach((p: ForumPost) => {
          if (p?.id) {
            allowedForumIds.add(p.id);
            apiForumMap.set(p.id, p);
          }
        });
        for (const [id, post] of localForumMap) {
          if (String(post.authorId || '') !== currentForumViewerId && !allowedForumIds.has(id)) localForumMap.delete(id);
        }
        emitMerged();
      }
    })
    .catch(() => {});

  const unsubSocket = realtimeSocket.subscribeToForumUpdates((post) => {
    if (post?.id) {
      allowedForumIds.add(post.id);
      wsForumMap.set(post.id, post);
      emitMerged();
    }
  });

  let unsubRtdbFeed: (() => void) | null = null;
  let unsubRtdbForumStats: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdbFeed = onValue(
        ref(rtdb, 'app_config/forum_feed'),
        (snap) => {
          rtdbFeedMap.clear();
          const val = snap.val();
          const now = getServerNowMs();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([id, raw]: [string, any]) => {
              if (!raw || typeof raw !== 'object') return;
              const resolvedCreatedAt =
                resolveTimestampMs(raw.createdAtMs) ??
                resolveTimestampMs(raw.createdAt) ??
                resolveTimestampMs(raw.timestamp) ??
                now;
              if (isForumPostExpired({ createdAt: resolvedCreatedAt }, now)) {
                set(ref(rtdb!, `app_config/forum_feed/${id}`), null).catch(() => {});
                return;
              }
              allowedForumIds.add(id);
              rtdbFeedMap.set(id, {
                id,
                authorId: raw.authorId || '',
                authorName: raw.authorName || 'عضو',
                authorAvatar: raw.authorAvatar || '',
                authorGender: raw.authorGender || 'male',
                authorCountryFlag: raw.authorCountryFlag || '🇪🇬',
                authorVipBadge: raw.authorVipBadge || '',
                authorRole: raw.authorRole || 'member',
                authorVerified: Boolean(raw.authorVerified || raw.authorRole === 'owner'),
                text: raw.text || '',
                imageUrl: raw.imageUrl || undefined,
                isPinned: Boolean(raw.isPinned),
                pinnedAt: typeof raw.pinnedAt === 'number' ? raw.pinnedAt : undefined,
                pinnedBy: raw.pinnedBy || undefined,
                likedBy: Array.isArray(raw.likedBy) ? raw.likedBy : [],
                likedUsers: raw.likedUsers && typeof raw.likedUsers === 'object' ? raw.likedUsers : {},
                likesCount: Number(raw.likesCount) || (Array.isArray(raw.likedBy) ? raw.likedBy.length : 0),
                commentsCount: Number(raw.commentsCount) || 0,
                viewsCount: Math.max(
                  Number(raw.viewsCount) || 0,
                  raw.viewers && typeof raw.viewers === 'object' ? Object.keys(raw.viewers).length : 0,
                  Array.isArray(raw.viewedBy) ? raw.viewedBy.length : 0
                ),
                viewedBy: Array.isArray(raw.viewedBy) ? raw.viewedBy : [],
                viewers: raw.viewers && typeof raw.viewers === 'object' ? raw.viewers : {},
                mentions: Array.isArray(raw.mentions) ? raw.mentions : [],
                createdAt: resolvedCreatedAt,
              });
            });
          }
          emitMerged();
        },
        () => {}
      );
    } catch {}

    try {
      unsubRtdbForumStats = onValue(
        ref(rtdb, 'app_config/forum_stats'),
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            rtdbForumStats = val;
            emitMerged();
          }
        },
        () => {}
      );
    } catch {}
  }

  let unsubFirestore: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const fetchLimit = Math.min(Math.max(pageLimit, 30), 60);
      const q = query(collection(db, 'forum_posts'), orderBy('createdAt', 'desc'), limit(fetchLimit));
      unsubFirestore = onSnapshot(
        q,
        (snapshot) => {
          if (snapshot.metadata?.fromCache && snapshot.empty && (fsForumMap.size > 0 || rtdbFeedMap.size > 0 || localForumMap.size > 0)) {
            return;
          }
          const deleted = readDeletedIdsStorage(DELETED_FORUM_KEY);
          const nowFallback = getServerNowMs();
          fsForumMap.clear();
          snapshot.docs.forEach((d) => {
            const data = d.data({ serverTimestamps: 'estimate' }) || {};
            const resolvedCreatedAt =
              resolveTimestampMs(data.createdAtMs) ??
              resolveTimestampMs(data.createdAt) ??
              resolveTimestampMs(data.timestamp) ??
              nowFallback;
            const post: ForumPost = {
              id: data.id || d.id,
              authorId: data.authorId || '',
              authorName: data.authorName || 'عضو',
              authorAvatar: data.authorAvatar || '',
              authorGender: data.authorGender || 'male',
              authorCountryFlag: data.authorCountryFlag || '🇪🇬',
              authorVipBadge: data.authorVipBadge || '',
              authorRole: data.authorRole || 'member',
              authorVerified: Boolean(data.authorVerified || data.authorRole === 'owner'),
              text: data.text || '',
              imageUrl: data.imageUrl || undefined,
              isPinned: Boolean(data.isPinned),
              pinnedAt: typeof data.pinnedAt === 'number' ? data.pinnedAt : undefined,
              pinnedBy: data.pinnedBy || undefined,
              likedBy: Array.isArray(data.likedBy) ? data.likedBy : [],
              likedUsers: data.likedUsers && typeof data.likedUsers === 'object' ? data.likedUsers : {},
              likesCount: Number(data.likesCount) || (Array.isArray(data.likedBy) ? data.likedBy.length : 0),
              commentsCount: Number(data.commentsCount) || 0,
              viewsCount: Math.max(
                Number(data.viewsCount) || 0,
                data.viewers && typeof data.viewers === 'object' ? Object.keys(data.viewers).length : 0,
                Array.isArray(data.viewedBy) ? data.viewedBy.length : 0
              ),
              viewedBy: Array.isArray(data.viewedBy) ? data.viewedBy : [],
              viewers: data.viewers && typeof data.viewers === 'object' ? data.viewers : {},
              mentions: Array.isArray(data.mentions) ? data.mentions : [],
              createdAt: resolvedCreatedAt
            };
            if (!post.id || deleted.has(post.id)) return;
            if (isForumPostExpired(post, nowFallback)) {
              return;
            }
            allowedForumIds.add(post.id);
            fsForumMap.set(post.id, post);
          });
          emitMerged();
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'forum_posts');
        }
      );
    } catch {}
  }

  const handleBus = (e: MessageEvent) => {
    if (e.data?.type === 'FORUM_POSTS_CHANGED') {
      try {
        const raw = localStorage.getItem(LOCAL_FORUM_KEY);
        const parsed: ForumPost[] = raw ? JSON.parse(raw) : [];
        localForumMap.clear();
        parsed.forEach((p) => {
          if (p?.id && String(p.authorId || '') === currentForumViewerId) {
            allowedForumIds.add(p.id);
            localForumMap.set(p.id, p);
          }
        });
      } catch {}
      emitMerged();
    }
  };
  const handleLocalSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (detail?.type === 'FORUM_POSTS_CHANGED') {
      handleBus({ data: { type: 'FORUM_POSTS_CHANGED' } } as MessageEvent);
    }
  };
  liveChatBus?.addEventListener('message', handleBus);
  if (typeof window !== 'undefined') {
    window.addEventListener('shat_masr_sync_event', handleLocalSync);
  }

  return () => {
    disposed = true;
    if (unsubFirestore) unsubFirestore();
    if (unsubRtdbFeed) unsubRtdbFeed();
    if (unsubRtdbForumStats) unsubRtdbForumStats();
    unsubSocket();
    liveChatBus?.removeEventListener('message', handleBus);
    if (typeof window !== 'undefined') {
      window.removeEventListener('shat_masr_sync_event', handleLocalSync);
    }
  };
}

export async function recordForumPostView(postId: string, viewer: User | string): Promise<void> {
  const viewerId = typeof viewer === 'string' ? viewer : viewer?.id;
  if (!postId || !viewerId) return;

  const viewerName = typeof viewer === 'string' ? 'عضو شات مصر' : (viewer.name || 'عضو شات مصر');
  const viewerAvatar = typeof viewer === 'string' ? '' : (viewer.avatar || '');
  const viewerEntry = {
    id: viewerId,
    userId: viewerId,
    name: viewerName,
    avatar: viewerAvatar,
    viewedAt: Date.now()
  };

  let alreadyCountedOrOwner = false;
  try {
    const raw = localStorage.getItem(LOCAL_FORUM_KEY);
    if (raw) {
      const list: ForumPost[] = JSON.parse(raw);
      const updated = list.map((p) => {
        if (p.id !== postId) return p;
        if (p.authorId === viewerId) {
          alreadyCountedOrOwner = true;
          return p;
        }
        const prevViewers = p.viewers || {};
        const viewedSet = new Set(p.viewedBy || []);
        if (prevViewers[viewerId] || viewedSet.has(viewerId)) {
          alreadyCountedOrOwner = true;
          return p;
        }
        viewedSet.add(viewerId);
        const nextViewers = { ...prevViewers, [viewerId]: viewerEntry };
        return {
          ...p,
          viewedBy: Array.from(viewedSet),
          viewers: nextViewers,
          viewsCount: Math.max((p.viewsCount || 0) + 1, Object.keys(nextViewers).length, viewedSet.size)
        };
      });
      localStorage.setItem(LOCAL_FORUM_KEY, JSON.stringify(updated));
    }
  } catch {}

  if (alreadyCountedOrOwner) return;

  if (rtdb) {
    rtdbRunTransaction(ref(rtdb, `app_config/forum_stats/${postId}`), (cur: any) => {
      const prev = cur && typeof cur === 'object' ? cur : {};
      const prevViewers = prev.viewers && typeof prev.viewers === 'object' ? prev.viewers : {};
      const prevViewedBy: string[] = Array.isArray(prev.viewedBy) ? [...prev.viewedBy] : [];
      if (prevViewers[viewerId] || prevViewedBy.includes(viewerId)) return prev;
      const nextViewers = { ...prevViewers, [viewerId]: viewerEntry };
      const nextViewedBy = [...prevViewedBy, viewerId];
      return {
        ...prev,
        viewers: nextViewers,
        viewedBy: nextViewedBy,
        viewsCount: Math.max(Number(prev.viewsCount) || 0, Object.keys(nextViewers).length, nextViewedBy.length),
      };
    }).catch(() => {});
  }

  if (db) {
    try {
      const postRef = doc(db, 'forum_posts', postId);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(postRef);
        if (!snap.exists()) return;
        const data = snap.data() as any;
        if (data.authorId === viewerId) return;
        const existingViewers = (data.viewers && typeof data.viewers === 'object' ? data.viewers : {}) as Record<string, any>;
        const existingViewedBy: string[] = Array.isArray(data.viewedBy) ? data.viewedBy : [];
        if (existingViewers[viewerId] || existingViewedBy.includes(viewerId)) return;
        const nextCount =
          Math.max(Number(data.viewsCount) || 0, Object.keys(existingViewers).length, existingViewedBy.length) + 1;
        tx.update(postRef, {
          [`viewers.${viewerId}`]: viewerEntry,
          viewedBy: arrayUnion(viewerId),
          viewsCount: nextCount
        });
      });
    } catch {}
  }
}

export async function createForumPost(user: User, text: string, imageUrl?: string): Promise<ForumPost> {
  const now = getServerNowMs();
  const id = `post_${now}_${Math.random().toString(36).substring(2, 7)}`;
  const cleanText = text.trim().slice(0, 2500);
  const mentionMatches = Array.from(cleanText.matchAll(/@([^\s،.!؟]+)/g)).map((m) => m[1].trim()).filter(Boolean);
  const post: ForumPost = {
    id,
    authorId: user.id,
    authorName: (user.name || 'عضو شات مصر').slice(0, 120),
    authorAvatar: user.avatar || '',
    authorGender: user.gender || 'male',
    authorCountryFlag: user.countryFlag || '🇪🇬',
    authorVipBadge: user.vipBadge || '',
    authorRole: user.role || 'member',
    authorVerified: Boolean(user.verified || user.role === 'owner'),
    text: cleanText,
    ...(imageUrl ? { imageUrl } : {}),
    isPinned: false,
    likedBy: [],
    likesCount: 0,
    commentsCount: 0,
    viewsCount: 0,
    viewedBy: [],
    viewers: {},
    mentions: mentionMatches,
    createdAt: now
  };

  try {
    const raw = localStorage.getItem(LOCAL_FORUM_KEY);
    const list: ForumPost[] = raw ? JSON.parse(raw) : [];
    list.unshift(post);
    localStorage.setItem(LOCAL_FORUM_KEY, JSON.stringify(list.slice(0, 150)));
  } catch {}
  liveChatBus?.postMessage({ type: 'FORUM_POSTS_CHANGED' });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'FORUM_POSTS_CHANGED' } }));
  }
  if (mentionMatches.length > 0) {
    liveChatBus?.postMessage({
      type: 'FORUM_MENTION_ALERT',
      authorId: user.id,
      authorName: user.name,
      mentions: mentionMatches,
      postId: id
    });
  }

  // Mirror to RTDB `app_config/forum_feed` so all connected users receive new posts instantly
  if (rtdb) {
    try {
      await set(ref(rtdb, `app_config/forum_feed/${id}`), post);
    } catch {}
  }

  try {
    await fetchWithFirebaseAuth('/api/forum/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ post })
    });
  } catch {}

  if (db) {
    try {
      await setDoc(doc(db, 'forum_posts', id), { ...post, createdAt: serverTimestamp(), createdAtMs: now });
    } catch (err) {
      console.warn('Firestore forum write notice:', err);
    }
  }
  recordMyContentArchive(user.id, 'post', {
    id,
    title: text.trim().slice(0, 140) || 'منشور جديد',
    imageUrl: imageUrl || '',
    createdAt: now,
    expiresAt: now + FORUM_POST_TTL_MS,
  }).catch(() => {});
  return post;
}

export async function toggleForumPostPin(
  postId: string,
  isPinned: boolean,
  pinnedBy?: string
): Promise<void> {
  const nextPinState = Boolean(isPinned);
  const pinnedAt = nextPinState ? Date.now() : 0;

  try {
    const raw = localStorage.getItem(LOCAL_FORUM_KEY);
    if (raw) {
      const list: ForumPost[] = JSON.parse(raw);
      const updated = list.map((p) =>
        p.id === postId
          ? {
              ...p,
              isPinned: nextPinState,
              pinnedAt: nextPinState ? pinnedAt : undefined,
              pinnedBy: nextPinState ? pinnedBy || 'الإدارة' : undefined,
            }
          : p
      );
      localStorage.setItem(LOCAL_FORUM_KEY, JSON.stringify(updated));
    }
  } catch {}
  liveChatBus?.postMessage({ type: 'FORUM_POSTS_CHANGED' });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'FORUM_POSTS_CHANGED' } }));
  }

  if (rtdb) {
    update(ref(rtdb, `app_config/forum_feed/${postId}`), {
      isPinned: nextPinState,
      pinnedAt: nextPinState ? pinnedAt : null,
      pinnedBy: nextPinState ? pinnedBy || 'الإدارة' : null,
    }).catch(() => {});
    update(ref(rtdb, `app_config/forum_stats/${postId}`), {
      isPinned: nextPinState,
      pinnedAt: nextPinState ? pinnedAt : null,
      pinnedBy: nextPinState ? pinnedBy || 'الإدارة' : null,
    }).catch(() => {});
  }

  if (db) {
    try {
      await setDoc(
        doc(db, 'forum_posts', postId),
        {
          isPinned: nextPinState,
          pinnedAt: nextPinState ? pinnedAt : null,
          pinnedBy: nextPinState ? pinnedBy || 'الإدارة' : null,
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `forum_posts/${postId}`);
    }
  }
}

export async function toggleForumPostLike(
  postId: string,
  userId: string,
  currentlyLiked: boolean,
  likerUser?: User,
  postAuthorId?: string
): Promise<void> {
  let resolvedAuthorId = postAuthorId || '';
  const likerSummary: ForumLikeUserSummary | null = likerUser
    ? {
        id: likerUser.id,
        name: likerUser.name || 'عضو شات مصر',
        avatar: likerUser.avatar || '',
        countryFlag: likerUser.countryFlag || '🇪🇬',
        role: likerUser.role || 'member',
        vipBadge: likerUser.vipBadge || '',
        gender: likerUser.gender || 'male'
      }
    : null;

  let nextLikedIdsSnapshot: string[] | null = null;
  let nextLikedUsersSnapshot: Record<string, any> | null = null;

  try {
    const raw = localStorage.getItem(LOCAL_FORUM_KEY);
    if (raw) {
      const list: ForumPost[] = JSON.parse(raw);
      const updated = list.map((p) => {
        if (p.id !== postId) return p;
        if (!resolvedAuthorId && p.authorId) resolvedAuthorId = p.authorId;
        const setIds = new Set(p.likedBy || []);
        const nextLikedUsers = { ...(p.likedUsers || {}) };
        if (currentlyLiked) {
          setIds.delete(userId);
          delete nextLikedUsers[userId];
        } else {
          setIds.add(userId);
          if (likerSummary) {
            nextLikedUsers[userId] = likerSummary;
          }
        }
        const likedBy = Array.from(setIds);
        nextLikedIdsSnapshot = likedBy;
        nextLikedUsersSnapshot = nextLikedUsers;
        return { ...p, likedBy, likedUsers: nextLikedUsers, likesCount: likedBy.length };
      });
      localStorage.setItem(LOCAL_FORUM_KEY, JSON.stringify(updated));
    }
  } catch {}
  liveChatBus?.postMessage({ type: 'FORUM_POSTS_CHANGED' });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'FORUM_POSTS_CHANGED' } }));
  }

  if (rtdb) {
    rtdbRunTransaction(ref(rtdb, `app_config/forum_stats/${postId}`), (cur: any) => {
      const prev = cur && typeof cur === 'object' ? cur : {};
      const likedBy = nextLikedIdsSnapshot ?? (Array.isArray(prev.likedBy) ? [...prev.likedBy] : []);
      if (!nextLikedIdsSnapshot) {
        const idx = likedBy.indexOf(userId);
        if (!currentlyLiked && idx === -1) likedBy.push(userId);
        if (currentlyLiked && idx >= 0) likedBy.splice(idx, 1);
      }
      const likedUsers = nextLikedUsersSnapshot ?? { ...(prev.likedUsers || {}) };
      if (!nextLikedUsersSnapshot) {
        if (currentlyLiked) delete likedUsers[userId];
        else if (likerSummary) likedUsers[userId] = likerSummary;
      }
      return {
        ...prev,
        likedBy,
        likedUsers,
        likesCount: likedBy.length,
        updatedAt: getServerNowMs(),
      };
    }).catch(() => {});
  }

  if (db) {
    try {
      if (!resolvedAuthorId) {
        const postSnap = await getDoc(doc(db, 'forum_posts', postId)).catch(() => null);
        if (postSnap?.exists()) {
          const pData = postSnap.data() as any;
          const authorCandidate = pData?.authorId || pData?.userId || pData?.ownerId;
          if (authorCandidate) resolvedAuthorId = String(authorCandidate);
        }
      }
      const updatePayload: Record<string, any> = {
        likedBy: currentlyLiked ? arrayRemove(userId) : arrayUnion(userId),
        likesCount: increment(currentlyLiked ? -1 : 1)
      };
      if (currentlyLiked) {
        updatePayload[`likedUsers.${userId}`] = deleteField();
      } else if (likerSummary) {
        updatePayload[`likedUsers.${userId}`] = likerSummary;
      }
      await updateDoc(doc(db, 'forum_posts', postId), updatePayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `forum_posts/${postId}`);
    }
  }

  if (!currentlyLiked && resolvedAuthorId && resolvedAuthorId !== userId) {
    const actorName = likerUser?.name || 'عضو شات مصر';
    sendUserRealtimeNotification({
      targetUserId: resolvedAuthorId,
      actorId: userId,
      actorName,
      actorAvatar: likerUser?.avatar || '',
      kind: 'forum_like',
      message: `أعجب ${actorName} بمنشورك في المنتدى`,
      refId: postId,
      dedupeKey: `like_forum_${userId}_${postId}`
    }).catch(() => {});
  }
}

export function subscribeToForumComments(
  postId: string,
  onUpdate: (comments: ForumComment[]) => void
): () => void {
  if (!postId) return () => {};
  const localKey = `shat_masr_forum_comments_${postId}`;
  const readLocal = (): ForumComment[] => {
    try {
      const raw = localStorage.getItem(localKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  };
  const commentsMap = new Map<string, ForumComment>();
  readLocal().forEach((c) => {
    if (c?.id) commentsMap.set(c.id, c);
  });

  const emitComments = (persist = false) => {
    const next = Array.from(commentsMap.values()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    if (persist) {
      try {
        localStorage.setItem(localKey, JSON.stringify(next));
      } catch {}
    }
    onUpdate(next);
  };

  if (commentsMap.size > 0) emitComments(false);

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      const commentsQ = rtdbQuery(ref(rtdb, `messages/forum_${postId}`), orderByChild('timestamp'), limitToLast(60));
      unsubRtdb = onValue(
        commentsQ,
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([cid, raw]: [string, any]) => {
              if (!raw || typeof raw !== 'object') return;
              const id = String(raw.id || cid);
              const createdAt = resolveTimestampMs(raw.timestamp ?? raw.createdAt) ?? Date.now();
              commentsMap.set(id, {
                id,
                postId,
                authorId: String(raw.authorId || raw.senderId || ''),
                authorName: String(raw.authorName || raw.senderName || 'عضو شات مصر'),
                authorAvatar: String(raw.authorAvatar || ''),
                authorRole: raw.authorRole || 'member',
                authorVipBadge: raw.authorVipBadge || '',
                authorVerified: Boolean(raw.authorVerified),
                text: String(raw.text || raw.content || ''),
                createdAt,
              });
            });
            emitComments(true);
          }
        },
        () => {}
      );
    } catch {}
  }

  let unsubFs: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const q = query(collection(db, 'forum_posts', postId, 'comments'), orderBy('createdAt', 'asc'), limit(50));
      unsubFs = onSnapshot(
        q,
        (snap) => {
          snap.docs.forEach((d) => {
            const data = d.data() as any;
            commentsMap.set(d.id, {
              id: d.id,
              ...data,
              createdAt: resolveTimestampMs(data.createdAt) ?? Date.now()
            });
          });
          emitComments(true);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `forum_posts/${postId}/comments`);
        }
      );
    } catch {}
  }

  const handleBus = (e: MessageEvent) => {
    if (e.data?.type === 'FORUM_COMMENTS_CHANGED' && e.data?.postId === postId) {
      readLocal().forEach((c) => c?.id && commentsMap.set(c.id, c));
      emitComments(false);
    }
  };
  const handleCustomSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (detail?.type === 'FORUM_COMMENTS_CHANGED' && detail?.postId === postId) {
      readLocal().forEach((c) => c?.id && commentsMap.set(c.id, c));
      emitComments(false);
    }
  };
  liveChatBus?.addEventListener('message', handleBus);
  if (typeof window !== 'undefined') {
    window.addEventListener('shat_masr_sync_event', handleCustomSync);
  }

  return () => {
    if (unsubFs) unsubFs();
    if (unsubRtdb) unsubRtdb();
    liveChatBus?.removeEventListener('message', handleBus);
    if (typeof window !== 'undefined') {
      window.removeEventListener('shat_masr_sync_event', handleCustomSync);
    }
  };
}

export async function addForumComment(
  postId: string,
  user: User,
  text: string,
  postAuthorId?: string
): Promise<ForumComment> {
  const now = getServerNowMs();
  const id = `cmt_${now}_${Math.random().toString(36).substring(2, 6)}`;
  const cleanText = text.trim().slice(0, 1200);
  const comment: ForumComment = {
    id,
    postId,
    authorId: user.id,
    authorName: (user.name || 'عضو شات مصر').slice(0, 120),
    authorAvatar: user.avatar || '',
    authorRole: user.role || 'member',
    authorVipBadge: user.vipBadge || '',
    authorVerified: Boolean(user.verified || user.role === 'owner'),
    text: cleanText,
    createdAt: now
  };

  let resolvedAuthorId = postAuthorId || '';
  try {
    const rawPosts = localStorage.getItem(LOCAL_FORUM_KEY);
    if (rawPosts) {
      const list: ForumPost[] = JSON.parse(rawPosts);
      const updated = list.map((p) => {
        if (p.id !== postId) return p;
        if (!resolvedAuthorId && p.authorId) resolvedAuthorId = p.authorId;
        return { ...p, commentsCount: (p.commentsCount || 0) + 1 };
      });
      localStorage.setItem(LOCAL_FORUM_KEY, JSON.stringify(updated));
      liveChatBus?.postMessage({ type: 'FORUM_POSTS_CHANGED' });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'FORUM_POSTS_CHANGED' } }));
      }
    }
  } catch {}

  const localKey = `shat_masr_forum_comments_${postId}`;
  try {
    const raw = localStorage.getItem(localKey);
    const list: ForumComment[] = raw ? JSON.parse(raw) : [];
    list.push(comment);
    localStorage.setItem(localKey, JSON.stringify(list));
    liveChatBus?.postMessage({ type: 'FORUM_COMMENTS_CHANGED', postId });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'FORUM_COMMENTS_CHANGED', postId } }));
    }
  } catch {}

  if (rtdb) {
    set(ref(rtdb, `messages/forum_${postId}/${id}`), {
      ...comment,
      id,
      senderId: user.id,
      timestamp: now,
      createdAt: now,
      text: cleanText.slice(0, 4000),
    }).catch(() => {});

    rtdbRunTransaction(ref(rtdb, `app_config/forum_stats/${postId}/commentsCount`), (cur) => (Number(cur) || 0) + 1)
      .catch(() => {});
  }

  if (db) {
    try {
      if (!resolvedAuthorId) {
        const postSnap = await getDoc(doc(db, 'forum_posts', postId)).catch(() => null);
        if (postSnap?.exists()) {
          const pData = postSnap.data() as any;
          const authorCandidate = pData?.authorId || pData?.userId || pData?.ownerId;
          if (authorCandidate) resolvedAuthorId = String(authorCandidate);
        }
      }
      await setDoc(doc(db, 'forum_posts', postId, 'comments', id), comment);
      await updateDoc(doc(db, 'forum_posts', postId), {
        commentsCount: increment(1)
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `forum_posts/${postId}/comments/${id}`);
    }
  }

  if (resolvedAuthorId && resolvedAuthorId !== user.id) {
    sendUserRealtimeNotification({
      targetUserId: resolvedAuthorId,
      actorId: user.id,
      actorName: user.name || 'عضو شات مصر',
      actorAvatar: user.avatar || '',
      kind: 'forum_comment',
      message: `علق ${user.name || 'عضو شات مصر'} على منشورك في المنتدى`,
      refId: postId,
      dedupeKey: `comment_forum_${id}`
    }).catch(() => {});
  }

  return comment;
}

export async function deleteForumPost(postId: string): Promise<void> {
  if (!postId) return;
  persistDeletedIdStorage(DELETED_FORUM_KEY, postId);
  try {
    const raw = localStorage.getItem(LOCAL_FORUM_KEY);
    if (raw) {
      const list: ForumPost[] = JSON.parse(raw);
      localStorage.setItem(LOCAL_FORUM_KEY, JSON.stringify(list.filter(p => p.id !== postId)));
    }
  } catch {}
  liveChatBus?.postMessage({ type: 'FORUM_POSTS_CHANGED' });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'FORUM_POSTS_CHANGED' } }));
  }
  if (rtdb) {
    set(ref(rtdb, `app_config/forum_feed/${postId}`), null).catch(() => {});
    set(ref(rtdb, `app_config/forum_stats/${postId}`), null).catch(() => {});
    set(ref(rtdb, `messages/forum_${postId}`), null).catch(() => {});
  }
  if (db) {
    try {
      const commentsSnap = await getDocs(collection(db, 'forum_posts', postId, 'comments')).catch(() => null);
      if (commentsSnap && !commentsSnap.empty) {
        await Promise.all(commentsSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
      }
      await deleteDoc(doc(db, 'forum_posts', postId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `forum_posts/${postId}`);
    }
  }
  markMyContentArchiveDeleted('post', postId).catch(() => {});
}

// ==========================================
// 24. SHARED DAILY ROOM MISSIONS (`room_daily_missions`)
// ==========================================
function getTodayKey(): string {
  return new Date().toISOString().split('T')[0];
}

function getDefaultSharedMissions(): SharedRoomMission[] {
  const dateKey = getTodayKey();
  return [
    {
      id: `shared_msgs_${dateKey}`,
      dateKey,
      title: 'تحدي المجلس النشيط 💬',
      description: 'تعاونوا معاً لإرسال 30 رسالة ترحيب ومشاركة في الغرف اليوم',
      icon: '💬',
      currentProgress: 6,
      targetProgress: 30,
      rewardCoins: 150,
      rewardVipLabel: 'عضوية VIP مؤقتة 24 ساعة',
      contributors: [],
      claimedBy: [],
      updatedAt: Date.now()
    },
    {
      id: `shared_likes_${dateKey}`,
      dateKey,
      title: 'حملة التفاعل والإعجابات ❤️',
      description: 'اجمعوا 15 تفاعل وقلب مشترك على رسائل الأعضاء والمنتدى',
      icon: '❤️',
      currentProgress: 4,
      targetProgress: 15,
      rewardCoins: 100,
      rewardVipLabel: 'شارة متفاعل ذهبي',
      contributors: [],
      claimedBy: [],
      updatedAt: Date.now()
    },
    {
      id: `shared_forum_${dateKey}`,
      dateKey,
      title: 'روح التعارف والضيافة 🌸',
      description: 'شاركوا في 10 منشورات أو تعليقات تعارف راقية اليوم',
      icon: '🌸',
      currentProgress: 2,
      targetProgress: 10,
      rewardCoins: 200,
      rewardVipLabel: 'VIP فضي ليوم واحد',
      contributors: [],
      claimedBy: [],
      updatedAt: Date.now()
    }
  ];
}

function readLocalClaimedMissionUsersMap(dateKey: string): Record<string, string[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(`shat_masr_shared_claims_map_${dateKey}`);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function mergeLocalMissionClaims(list: SharedRoomMission[], dateKey: string): SharedRoomMission[] {
  const claimsMap = readLocalClaimedMissionUsersMap(dateKey);
  return list.map((m) => {
    const localClaimers = claimsMap[m.id] || [];
    if (localClaimers.length === 0) return m;
    return {
      ...m,
      claimedBy: Array.from(new Set([...(m.claimedBy || []), ...localClaimers])),
    };
  });
}

export function subscribeToSharedRoomMissions(
  onUpdate: (missions: SharedRoomMission[]) => void
): () => void {
  const dateKey = getTodayKey();
  const localKey = `shat_masr_shared_missions_${dateKey}`;

  const getLocal = (): SharedRoomMission[] => {
    try {
      const raw = localStorage.getItem(localKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return mergeLocalMissionClaims(parsed, dateKey);
        }
      }
    } catch {}
    const defaults = mergeLocalMissionClaims(getDefaultSharedMissions(), dateKey);
    try {
      localStorage.setItem(localKey, JSON.stringify(defaults));
    } catch {}
    return defaults;
  };

  onUpdate(getLocal());

  let unsubFirestore: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const q = query(collection(db, 'room_daily_missions'), where('dateKey', '==', dateKey), limit(20));
      unsubFirestore = onSnapshot(
        q,
        (snap) => {
          if (snap.empty) {
            const defaults = mergeLocalMissionClaims(getDefaultSharedMissions(), dateKey);
            onUpdate(defaults);
            return;
          }
          const rawList: SharedRoomMission[] = snap.docs.map(d => d.data() as SharedRoomMission);
          const list = mergeLocalMissionClaims(rawList, dateKey);
          try {
            localStorage.setItem(localKey, JSON.stringify(list));
          } catch {}
          onUpdate(list);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'room_daily_missions');
        }
      );
    } catch {}
  }

  const handleBus = (e: MessageEvent) => {
    if (e.data?.type === 'SHARED_MISSIONS_CHANGED') {
      onUpdate(getLocal());
    }
  };
  const handleLocalSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (detail?.type === 'SHARED_MISSIONS_CHANGED') {
      onUpdate(getLocal());
    }
  };
  liveChatBus?.addEventListener('message', handleBus);
  if (typeof window !== 'undefined') {
    window.addEventListener('shat_masr_sync_event', handleLocalSync);
  }

  return () => {
    if (unsubFirestore) unsubFirestore();
    liveChatBus?.removeEventListener('message', handleBus);
    if (typeof window !== 'undefined') {
      window.removeEventListener('shat_masr_sync_event', handleLocalSync);
    }
  };
}

export async function contributeToSharedRoomMission(
  missionType: 'messages' | 'likes' | 'forum',
  userId: string,
  amount: number = 1
): Promise<void> {
  const dateKey = getTodayKey();
  const missionId =
    missionType === 'messages'
      ? `shared_msgs_${dateKey}`
      : missionType === 'likes'
      ? `shared_likes_${dateKey}`
      : `shared_forum_${dateKey}`;
  const localKey = `shat_masr_shared_missions_${dateKey}`;

  try {
    const raw = localStorage.getItem(localKey);
    const list: SharedRoomMission[] = raw ? JSON.parse(raw) : getDefaultSharedMissions();
    const updated = list.map((m) => {
      if (m.id !== missionId) return m;
      const contribSet = new Set(m.contributors || []);
      contribSet.add(userId);
      return {
        ...m,
        currentProgress: Math.min(m.targetProgress, (m.currentProgress || 0) + amount),
        contributors: Array.from(contribSet),
        updatedAt: Date.now()
      };
    });
    localStorage.setItem(localKey, JSON.stringify(updated));
    liveChatBus?.postMessage({ type: 'SHARED_MISSIONS_CHANGED' });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'SHARED_MISSIONS_CHANGED' } }));
    }
  } catch {}

  if (db) {
    try {
      const mRef = doc(db, 'room_daily_missions', missionId);
      await setDoc(
        mRef,
        {
          currentProgress: increment(amount),
          contributors: arrayUnion(userId),
          updatedAt: Date.now()
        },
        { merge: true }
      );
    } catch {}
  }
}

export async function claimSharedMissionReward(missionId: string, userId: string): Promise<void> {
  const dateKey = getTodayKey();
  const localKey = `shat_masr_shared_missions_${dateKey}`;

  try {
    const claimsMap = readLocalClaimedMissionUsersMap(dateKey);
    const prev = Array.isArray(claimsMap[missionId]) ? claimsMap[missionId] : [];
    claimsMap[missionId] = Array.from(new Set([...prev, userId]));
    localStorage.setItem(`shat_masr_shared_claims_map_${dateKey}`, JSON.stringify(claimsMap));
  } catch {}

  try {
    const raw = localStorage.getItem(localKey);
    const list: SharedRoomMission[] = raw ? JSON.parse(raw) : getDefaultSharedMissions();
    const updated = list.map(m =>
      m.id === missionId
        ? { ...m, claimedBy: Array.from(new Set([...(m.claimedBy || []), userId])) }
        : m
    );
    localStorage.setItem(localKey, JSON.stringify(updated));
    liveChatBus?.postMessage({ type: 'SHARED_MISSIONS_CHANGED' });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shat_masr_sync_event', { detail: { type: 'SHARED_MISSIONS_CHANGED' } }));
    }
  } catch {}

  if (db) {
    try {
      await setDoc(
        doc(db, 'room_daily_missions', missionId),
        { claimedBy: arrayUnion(userId) },
        { merge: true }
      );
    } catch {}
  }
}

// ==========================================
// 25. USER REPORTS (`user_reports`) & ADMIN TOOLS
// ==========================================
const LOCAL_REPORTS_KEY = 'shat_masr_user_reports_v1';

export async function submitUserReport(report: Omit<UserReport, 'id' | 'status'>): Promise<UserReport & { autoMuted?: boolean }> {
  const id = `rep_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const full: UserReport = {
    ...report,
    id,
    status: 'pending'
  };

  let localCountForTarget = 0;
  try {
    const raw = localStorage.getItem(LOCAL_REPORTS_KEY);
    const list: UserReport[] = raw ? JSON.parse(raw) : [];
    list.unshift(full);
    localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(list.slice(0, 150)));
    localCountForTarget = list.filter(
      (r) => r.reportedUserId === report.reportedUserId && r.status !== 'dismissed'
    ).length;
  } catch {}

  realtimeSocket.sendUserReport(full);
  liveChatBus?.postMessage({ type: 'USER_REPORTS_CHANGED' });

  let fsCountForTarget = localCountForTarget;
  if (db) {
    try {
      await setDoc(doc(db, 'user_reports', id), full);
      const q = query(
        collection(db, 'user_reports'),
        where('reportedUserId', '==', report.reportedUserId),
        limit(10)
      );
      const snap = await getDocs(q);
      fsCountForTarget = Math.max(
        localCountForTarget,
        snap.docs.filter((d) => d.data()?.status !== 'dismissed').length
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `user_reports/${id}`);
    }
  }

  // Auto-mute on 3+ reports pending moderator review
  let autoMuted = false;
  if (fsCountForTarget >= 3 && report.reportedUserId) {
    autoMuted = true;
    await adminUpdateUser(report.reportedUserId, { isMuted: true }).catch(() => {});
  }

  return { ...full, autoMuted };
}

export function subscribeToUserReports(onUpdate: (reports: UserReport[]) => void): () => void {
  const reportsMap = new Map<string, UserReport>();
  const emit = () => {
    const sorted = Array.from(reportsMap.values()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    onUpdate(sorted);
  };

  try {
    const raw = localStorage.getItem(LOCAL_REPORTS_KEY);
    if (raw) {
      (JSON.parse(raw) as UserReport[]).forEach(r => {
        if (r && r.id) reportsMap.set(r.id, r);
      });
    }
  } catch {}
  emit();

  if (typeof fetch === 'function') {
    fetch('/api/admin/reports')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (Array.isArray(data?.reports)) {
          data.reports.forEach((r: UserReport) => {
            if (r && r.id) reportsMap.set(r.id, r);
          });
          emit();
        }
      })
      .catch(() => {});
  }

  const unsubWs = realtimeSocket.subscribeToAdminReports((r: UserReport) => {
    if (r && r.id) {
      reportsMap.set(r.id, r);
      emit();
    }
  });

  let unsubFs: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const q = query(collection(db, 'user_reports'), orderBy('timestamp', 'desc'), limit(100));
      unsubFs = onSnapshot(
        q,
        (snap) => {
          snap.docs.forEach(d => {
            const data = d.data() as UserReport;
            reportsMap.set(d.id, { ...data, id: data.id || d.id });
          });
          emit();
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'user_reports');
        }
      );
    } catch {}
  }

  return () => {
    unsubWs();
    if (unsubFs) unsubFs();
  };
}

export async function resolveUserReportStatus(
  reportId: string,
  status: 'reviewed' | 'dismissed',
  actor?: { id?: string; name?: string }
): Promise<void> {
  try {
    const raw = localStorage.getItem(LOCAL_REPORTS_KEY);
    if (raw) {
      const list: UserReport[] = JSON.parse(raw);
      localStorage.setItem(
        LOCAL_REPORTS_KEY,
        JSON.stringify(list.map(r => (r.id === reportId ? { ...r, status } : r)))
      );
    }
  } catch {}

  liveChatBus?.postMessage({ type: 'USER_REPORT_RESOLVED', reportId, status });

  if (db) {
    try {
      await updateDoc(doc(db, 'user_reports', reportId), { status });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `user_reports/${reportId}`);
    }
  }

  writeAdminLog({
    action: status === 'reviewed' ? 'resolve_report' : 'dismiss_report',
    actorId: actor?.id || currentAuthUid || 'system_admin',
    actorName: actor?.name || 'الإدارة العليا',
    details: `معالجة البلاغ #${reportId} (${status})`,
  }).catch(() => {});
}

export interface OwnerPendingSummary {
  pendingPaymentsCount: number;
  pendingReportsCount: number;
  totalPendingCount: number;
  latestPendingPayment: PendingPaymentOrder | null;
  latestPendingReport: UserReport | null;
}

export function subscribeToOwnerPendingItems(
  onUpdate: (summary: OwnerPendingSummary) => void
): () => void {
  const pendingPaymentsMap = new Map<string, PendingPaymentOrder>();
  const pendingReportsMap = new Map<string, UserReport>();
  let emitTimer: ReturnType<typeof setTimeout> | null = null;

  const emitSummary = () => {
    if (emitTimer) clearTimeout(emitTimer);
    emitTimer = setTimeout(() => {
      const payments = Array.from(pendingPaymentsMap.values()).sort(
        (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
      );
      const reports = Array.from(pendingReportsMap.values()).sort(
        (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
      );
      onUpdate({
        pendingPaymentsCount: payments.length,
        pendingReportsCount: reports.length,
        totalPendingCount: payments.length + reports.length,
        latestPendingPayment: payments[0] || null,
        latestPendingReport: reports[0] || null,
      });
    }, 30);
  };

  let unsubFsPay: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const payQ = query(
        collection(db, 'payment_requests'),
        where('status', '==', 'pending'),
        limit(50)
      );
      unsubFsPay = onSnapshot(
        payQ,
        (snap) => {
          if (
            ((snap.metadata?.fromCache && snap.empty) ||
              (typeof navigator !== 'undefined' && navigator.onLine === false && snap.empty)) &&
            pendingPaymentsMap.size > 0
          ) {
            return;
          }
          const nextIds = new Set<string>();
          snap.docs.forEach((d) => {
            const data = d.data() as any;
            if ((data.status || 'pending') !== 'pending') return;
            nextIds.add(d.id);
            pendingPaymentsMap.set(d.id, {
              id: d.id,
              userId: data.userId || '',
              userName: data.userName || data.senderName || 'عضو شات مصر',
              senderName: data.senderName || data.userName || '',
              amount: Number(data.amount ?? data.amountEgp) || 0,
              amountEgp: Number(data.amountEgp ?? data.amount) || 0,
              note: data.note || '',
              type: data.type,
              itemName: data.itemName,
              coins: typeof data.coins === 'number' ? data.coins : undefined,
              vipTierId: data.vipTierId,
              paymentMethod: data.paymentMethod,
              senderAccountOrPhone: data.senderAccountOrPhone || '',
              transactionRef: data.transactionRef || '',
              status: 'pending',
              timestamp:
                Number(data.timestamp) ||
                (data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now()),
            });
          });
          Array.from(pendingPaymentsMap.keys()).forEach((k) => {
            if (!nextIds.has(k) && k.startsWith('pay_')) {
              pendingPaymentsMap.delete(k);
            }
          });
          emitSummary();
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'payment_requests_pending');
        }
      );
    } catch {}
  }

  let unsubRtdbPay: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdbPay = onValue(
        ref(rtdb, 'payments_pending'),
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([key, data]: [string, any]) => {
              if (!data || typeof data !== 'object') return;
              if ((data.status || 'pending') === 'pending') {
                pendingPaymentsMap.set(key, {
                  id: key,
                  userId: data.userId || '',
                  userName: data.userName || data.senderName || 'عضو شات مصر',
                  senderName: data.senderName || data.userName || '',
                  amount: Number(data.amount ?? data.amountEgp) || 0,
                  amountEgp: Number(data.amountEgp ?? data.amount) || 0,
                  note: data.note || '',
                  type: data.type,
                  itemName: data.itemName,
                  coins: typeof data.coins === 'number' ? data.coins : undefined,
                  vipTierId: data.vipTierId,
                  paymentMethod: data.paymentMethod,
                  senderAccountOrPhone: data.senderAccountOrPhone || '',
                  transactionRef: data.transactionRef || '',
                  status: 'pending',
                  timestamp: Number(data.timestamp) || Date.now(),
                });
              } else {
                pendingPaymentsMap.delete(key);
              }
            });
            emitSummary();
          }
        },
        (err) => {
          console.warn('Owner pending RTDB listener notice:', err);
        }
      );
    } catch {}
  }

  let unsubFsReports: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const repQ = query(
        collection(db, 'user_reports'),
        where('status', '==', 'pending'),
        limit(50)
      );
      unsubFsReports = onSnapshot(
        repQ,
        (snap) => {
          if (
            ((snap.metadata?.fromCache && snap.empty) ||
              (typeof navigator !== 'undefined' && navigator.onLine === false && snap.empty)) &&
            pendingReportsMap.size > 0
          ) {
            return;
          }
          const nextIds = new Set<string>();
          snap.docs.forEach((d) => {
            const data = d.data() as UserReport;
            if ((data.status || 'pending') !== 'pending') return;
            const id = data.id || d.id;
            nextIds.add(id);
            pendingReportsMap.set(id, { ...data, id });
          });
          Array.from(pendingReportsMap.keys()).forEach((k) => {
            if (!nextIds.has(k)) {
              pendingReportsMap.delete(k);
            }
          });
          emitSummary();
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'user_reports_pending');
        }
      );
    } catch {}
  }

  const unsubWsReports = realtimeSocket.subscribeToAdminReports((r: UserReport) => {
    if (!r?.id) return;
    if ((r.status || 'pending') === 'pending') {
      pendingReportsMap.set(r.id, r);
    } else {
      pendingReportsMap.delete(r.id);
    }
    emitSummary();
  });

  const handleBus = (e: MessageEvent) => {
    if (e.data?.type === 'NEW_PAYMENT_REQUEST' && e.data.order?.id) {
      pendingPaymentsMap.set(e.data.order.id, { ...e.data.order, status: 'pending' });
      emitSummary();
    } else if (
      (e.data?.type === 'PAYMENT_APPROVED' || e.data?.type === 'PAYMENT_REJECTED') &&
      e.data.paymentId
    ) {
      pendingPaymentsMap.delete(e.data.paymentId);
      emitSummary();
    } else if (e.data?.type === 'USER_REPORT_RESOLVED' && e.data.reportId) {
      pendingReportsMap.delete(e.data.reportId);
      emitSummary();
    }
  };
  liveChatBus?.addEventListener('message', handleBus);

  emitSummary();

  return () => {
    if (emitTimer) clearTimeout(emitTimer);
    if (unsubFsPay) unsubFsPay();
    if (unsubRtdbPay) unsubRtdbPay();
    if (unsubFsReports) unsubFsReports();
    unsubWsReports();
    liveChatBus?.removeEventListener('message', handleBus);
  };
}

// ==========================================
// 26. GOD MODE & OWNER-ONLY SECRET PM INSPECTOR
// ==========================================
export async function purgeRoomMessages(
  roomId: string,
  actor?: { id?: string; name?: string }
): Promise<void> {
  try {
    localStorage.removeItem(`messages_room_${roomId}`);
  } catch {}
  realtimeSocket.sendClearRoomMessages(roomId);

  if (rtdb) {
    remove(ref(rtdb, `messages/${roomId}`)).catch(() => {});
    remove(ref(rtdb, `room_last_messages/${roomId}`)).catch(() => {});
  }
  if (db) {
    try {
      const snap = await getDocs(collection(db, 'rooms', roomId, 'messages'));
      await Promise.all(snap.docs.map(d => deleteDoc(d.ref).catch(() => {})));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `rooms/${roomId}/messages`);
    }
  }

  writeAdminLog({
    action: 'purge_room_messages',
    actorId: actor?.id || currentAuthUid || 'system_admin',
    actorName: actor?.name || 'الإدارة العليا',
    details: `تفريغ رسائل الغرفة ${roomId}`,
  }).catch(() => {});
}

export interface SecretDirectChatThread {
  chatId: string;
  participants: string[];
  lastMessage: string;
  lastSenderId?: string;
  lastSenderName?: string;
  lastTimestamp: number;
}

function isPrimaryOwnerAuthorized(ownerEmailOrFlag: string | boolean | undefined): boolean {
  if (ownerEmailOrFlag === true) return true;
  if (
    typeof ownerEmailOrFlag === 'string' &&
    ownerEmailOrFlag.toLowerCase().trim() === PRIMARY_OWNER_EMAIL.toLowerCase()
  ) {
    return true;
  }
  if (typeof window !== 'undefined') {
    try {
      const savedEmail = (localStorage.getItem('arab_chat_auth_email') || '').toLowerCase().trim();
      if (savedEmail === PRIMARY_OWNER_EMAIL.toLowerCase()) return true;
      const savedRaw = localStorage.getItem('arab_chat_user');
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw);
        if (parsed?.email?.toLowerCase().trim() === PRIMARY_OWNER_EMAIL.toLowerCase()) return true;
        if (parsed?.role === 'owner') return true;
      }
    } catch {}
  }
  return false;
}

export function subscribeAllDirectChatsForOwner(
  ownerEmail: string | boolean | undefined,
  onUpdate: (threads: SecretDirectChatThread[]) => void
): () => void {
  if (!isPrimaryOwnerAuthorized(ownerEmail)) {
    onUpdate([]);
    return () => {};
  }

  const threadsMap = new Map<string, SecretDirectChatThread>();
  let disposed = false;

  const emit = () => {
    if (disposed) return;
    const pendingDecrypts: Promise<void>[] = [];
    const list = Array.from(threadsMap.values())
      .map((t) => {
        if (!isEncryptedPayload(t.lastMessage)) return t;
        const scopeId = `dm:${t.chatId}`;
        const cached = tryDecryptChatTextSync(t.lastMessage, scopeId);
        if (cached) return { ...t, lastMessage: cached };
        const rawEnc = t.lastMessage;
        pendingDecrypts.push(
          decryptChatText(rawEnc, scopeId).then((plain) => {
            if (plain !== rawEnc && !disposed) emit();
          })
        );
        return { ...t, lastMessage: '🔒 رسالة مشفرة' };
      })
      .sort((a, b) => (b.lastTimestamp || 0) - (a.lastTimestamp || 0));
    onUpdate(list);
    if (pendingDecrypts.length > 0) {
      Promise.all(pendingDecrypts).catch(() => {});
    }
  };

  if (typeof fetch === 'function') {
    fetchWithFirebaseAuth('/api/admin/direct-chats')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.threads)) {
          data.threads.forEach((t: any) => {
            if (t?.chatId) {
              threadsMap.set(t.chatId, {
                chatId: t.chatId,
                participants: Array.isArray(t.participants) ? t.participants : [],
                lastMessage: t.lastMessage || '',
                lastSenderId: t.lastSenderId,
                lastSenderName: t.lastSenderName,
                lastTimestamp: Number(t.lastTimestamp) || Date.now()
              });
            }
          });
          emit();
        }
      })
      .catch(() => {});
  }

  const unsubSocket = realtimeSocket.subscribeToGlobalDirectMessages((msg, convId) => {
    if (!convId || !msg) return;
    const prev = threadsMap.get(convId);
    const participants = Array.from(
      new Set([
        ...(prev?.participants || []),
        msg.senderId,
        msg.recipientId
      ].filter(Boolean) as string[])
    );
    threadsMap.set(convId, {
      chatId: convId,
      participants,
      lastMessage: msg.content || msg.text || prev?.lastMessage || 'رسالة خاصة',
      lastSenderId: msg.senderId,
      lastSenderName: msg.senderName,
      lastTimestamp: Number(msg.timestamp) || Date.now()
    });
    emit();
  });

  let unsubFirestore: (() => void) | null = null;

  const ingestOwnerThreads = (snap: any) => {
    snap.docs.forEach((d: QueryDocumentSnapshot<DocumentData>) => {
      const data = d.data({ serverTimestamps: 'estimate' }) || {};
      const fallbackParticipants = d.id.includes('_') ? d.id.split('_').filter(Boolean) : [];
      const participants =
        Array.isArray(data.participants) && data.participants.length > 0
          ? data.participants.filter(Boolean)
          : fallbackParticipants;
      const nextTs =
        resolveTimestampMs(data.updatedAt) ??
        resolveTimestampMs(data.lastTimestamp) ??
        Date.now();
      const prev = threadsMap.get(d.id);
      if (!prev || nextTs >= prev.lastTimestamp) {
        threadsMap.set(d.id, {
          chatId: data.chatId || d.id,
          participants,
          lastMessage: data.lastMessage || '',
          lastSenderId: data.lastSenderId,
          lastSenderName: data.lastSenderName,
          lastTimestamp: nextTs
        });
      }
    });
    emit();
  };

  if (db) {
    try {
      unsubFirestore = onSnapshot(
        query(collection(db, 'privateChats'), limit(100)),
        ingestOwnerThreads,
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'privateChats');
        }
      );
    } catch {}
  }

  return () => {
    disposed = true;
    unsubSocket();
    if (unsubFirestore) unsubFirestore();
  };
}

export async function fetchFullDirectConversationForOwner(
  chatId: string,
  ownerEmail: string | boolean | undefined
): Promise<Message[]> {
  if (!isPrimaryOwnerAuthorized(ownerEmail) || !chatId) return [];
  const merged = new Map<string, Message>();

  if (typeof fetch === 'function') {
    try {
      const res = await fetchWithFirebaseAuth(`/api/admin/direct-chats/${encodeURIComponent(chatId)}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.messages)) {
          data.messages.forEach((m: any) => {
            if (m?.id) {
              merged.set(String(m.id), {
                ...m,
                id: String(m.id),
                content: m.content || m.text || '',
                text: m.text || m.content || '',
                timestamp: Number(m.timestamp || m.createdAt) || Date.now(),
                createdAt: Number(m.createdAt || m.timestamp) || Date.now(),
              } as Message);
            }
          });
        }
      }
    } catch {}
  }

  if (db) {
    try {
      const snap = await getDocs(
        query(collection(db, 'privateChats', chatId, 'messages'), orderBy('createdAt', 'desc'), limit(500))
      );
      snap.docs.forEach((d) => {
        const mapped = mapFirestoreDirectMessage(d);
        if (mapped?.id) {
          merged.set(mapped.id, { ...merged.get(mapped.id), ...mapped });
        }
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `privateChats/${chatId}/messages`);
    }
  }

  const sorted = Array.from(merged.values()).sort(
    (a, b) => (a.createdAt || a.timestamp || 0) - (b.createdAt || b.timestamp || 0)
  );
  const { messages: decrypted } = await decryptMessageList(sorted, `dm:${chatId}`);
  return decrypted;
}

export function subscribeDirectMessagesSilentForOwner(
  chatId: string,
  ownerEmail: string | boolean | undefined,
  onMessages: (messages: Message[]) => void
): () => void {
  if (!isPrimaryOwnerAuthorized(ownerEmail) || !chatId) {
    onMessages([]);
    return () => {};
  }

  const msgsMap = new Map<string, Message>();
  const scopeId = `dm:${chatId}`;
  let disposed = false;

  const emit = () => {
    if (disposed) return;
    const rawList = Array.from(msgsMap.values()).sort(
      (a, b) => (a.createdAt || a.timestamp || 0) - (b.createdAt || b.timestamp || 0)
    );
    const displayList = rawList.map((m) => applyCachedMessageDecryption(m, scopeId));
    onMessages(displayList);

    const needsAsyncDecrypt = rawList.some(
      (m) =>
        isEncryptedPayload(m.content) ||
        isEncryptedPayload(m.text) ||
        isEncryptedPayload(m.replyTo?.content) ||
        isEncryptedPayload(m.replyTo?.text)
    );
    if (needsAsyncDecrypt) {
      decryptMessageList(rawList, scopeId)
        .then(({ resolvedAny }) => {
          if (resolvedAny && !disposed) emit();
        })
        .catch(() => {});
    }
  };

  if (typeof fetch === 'function') {
    fetchWithFirebaseAuth(`/api/admin/direct-chats/${encodeURIComponent(chatId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.messages) && data.messages.length > 0) {
          data.messages.forEach((m: any) => {
            if (m?.id) {
              msgsMap.set(String(m.id), {
                ...m,
                id: String(m.id),
                content: m.content || m.text || '',
                text: m.text || m.content || '',
                timestamp: Number(m.timestamp || m.createdAt) || Date.now(),
                createdAt: Number(m.createdAt || m.timestamp) || Date.now(),
              } as Message);
            }
          });
          emit();
        }
      })
      .catch(() => {});
  }

  let unsub: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      unsub = onSnapshot(
        query(collection(db, 'privateChats', chatId, 'messages'), orderBy('createdAt', 'desc'), limit(250)),
        (snap) => {
          snap.docs.forEach((d) => {
            const mapped = mapFirestoreDirectMessage(d);
            if (mapped?.id) {
              msgsMap.set(mapped.id, { ...msgsMap.get(mapped.id), ...mapped });
            }
          });
          emit();
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `privateChats/${chatId}/messages`);
          if (msgsMap.size === 0) onMessages([]);
        }
      );
    } catch {
      if (msgsMap.size === 0) onMessages([]);
    }
  } else {
    emit();
  }

  return () => {
    disposed = true;
    if (unsub) unsub();
  };
}

// ==========================================
// 25. ROOM LOCK SETTINGS (Firestore + RTDB + WebSocket + BroadcastChannel + localStorage)
// ==========================================
export async function setRoomLockState(
  roomId: string,
  isLocked: boolean,
  updatedBy?: string
): Promise<void> {
  const cleanRoomId = String(roomId || '').trim();
  if (!cleanRoomId || cleanRoomId.includes('/')) {
    throw new Error('معرّف الغرفة غير صالح');
  }
  const nextLocked = Boolean(isLocked);
  const payload = {
    isLocked: nextLocked,
    updatedBy: updatedBy || 'admin',
    updatedAt: Date.now()
  };
  const errors: unknown[] = [];
  let realtimeSaved = false;
  let firestoreSaved = false;

  if (rtdb) {
    try {
      const lockRef = ref(rtdb, `rooms_lock/${cleanRoomId}`);
      if (nextLocked) await set(lockRef, payload);
      else await remove(lockRef);
      realtimeSaved = true;
    } catch (error) {
      errors.push(error);
      console.warn('RTDB room lock save failed:', error);
    }
  }

  if (db && !isFirestoreQuotaExceeded) {
    try {
      await setDoc(
        doc(db, 'rooms', cleanRoomId),
        { roomId: cleanRoomId, ...payload },
        { merge: true }
      );
      firestoreSaved = true;
    } catch (error) {
      errors.push(error);
      console.warn('Firestore room lock save failed:', error);
    }
  }

  if (!realtimeSaved && !firestoreSaved) {
    throw errors[0] || new Error('تعذر حفظ حالة قفل الغرفة على Firebase');
  }

  // Cache and notify other clients only after at least one server write succeeds.
  try {
    if (nextLocked) localStorage.setItem(`room_lock_${cleanRoomId}`, 'true');
    else localStorage.removeItem(`room_lock_${cleanRoomId}`);
  } catch {}

  realtimeSocket.updateRoomLock(cleanRoomId, nextLocked);
  liveChatBus?.postMessage({
    type: 'ROOM_LOCK_UPDATE',
    roomId: cleanRoomId,
    isLocked: nextLocked
  });
}

export function subscribeToRoomLockState(
  roomId: string,
  onUpdate: (isLocked: boolean) => void
): () => void {
  if (!roomId) return () => {};
  const localKey = `room_lock_${roomId}`;

  const saveLocal = (locked: boolean) => {
    try {
      if (locked) {
        localStorage.setItem(localKey, 'true');
      } else {
        localStorage.removeItem(localKey);
      }
    } catch {}
  };

  try {
    const cached = localStorage.getItem(localKey);
    if (cached === 'true') {
      onUpdate(true);
    }
  } catch {}

  const unsubSocket = realtimeSocket.subscribeToRoomLock(roomId, (locked) => {
    saveLocal(Boolean(locked));
    onUpdate(Boolean(locked));
  });

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      const lockRef = ref(rtdb, `rooms_lock/${roomId}`);
      unsubRtdb = onValue(lockRef, (snapshot) => {
        const val = snapshot.val();
        if (val && typeof val === 'object' && typeof val.isLocked === 'boolean') {
          saveLocal(val.isLocked);
          onUpdate(val.isLocked);
        } else if (val === null) {
          saveLocal(false);
          onUpdate(false);
        }
      });
    } catch {}
  }

  let unsubFirestore: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      unsubFirestore = onSnapshot(
        doc(db, 'rooms', roomId),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (typeof data?.isLocked === 'boolean') {
              saveLocal(data.isLocked);
              onUpdate(data.isLocked);
            }
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, `rooms/${roomId}`);
        }
      );
    } catch {}
  }

  const handleBroadcast = (e: MessageEvent) => {
    if (e.data?.type === 'ROOM_LOCK_UPDATE' && e.data.roomId === roomId) {
      const nextLocked = Boolean(e.data.isLocked);
      saveLocal(nextLocked);
      onUpdate(nextLocked);
    }
  };
  liveChatBus?.addEventListener('message', handleBroadcast);

  return () => {
    unsubSocket();
    if (unsubRtdb) unsubRtdb();
    if (unsubFirestore) unsubFirestore();
    liveChatBus?.removeEventListener('message', handleBroadcast);
  };
}

// Shared Firestore `rooms` collection multiplexer (locks + lastMessages share 1 Watch target)
type RoomsDocMapListener = (docsById: Map<string, Record<string, any>>) => void;
const sharedFsRoomsListeners = new Set<RoomsDocMapListener>();
const sharedFsRoomsCache = new Map<string, Record<string, any>>();
let sharedFsRoomsUnsub: (() => void) | null = null;
let sharedFsRoomsHasInitial = false;

function subscribeSharedFirestoreRooms(listener: RoomsDocMapListener): () => void {
  sharedFsRoomsListeners.add(listener);
  if (sharedFsRoomsHasInitial) {
    try {
      listener(new Map(sharedFsRoomsCache));
    } catch {}
  }
  if (!sharedFsRoomsUnsub && db && !isFirestoreQuotaExceeded) {
    try {
      sharedFsRoomsUnsub = onSnapshot(
        query(collection(db, 'rooms'), limit(50)),
        (snap) => {
          sharedFsRoomsHasInitial = true;
          sharedFsRoomsCache.clear();
          snap.docs.forEach((d) => {
            sharedFsRoomsCache.set(d.id, d.data() || {});
          });
          sharedFsRoomsListeners.forEach((cb) => {
            try {
              cb(new Map(sharedFsRoomsCache));
            } catch {}
          });
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'rooms');
        }
      );
    } catch {}
  }
  return () => {
    sharedFsRoomsListeners.delete(listener);
    if (sharedFsRoomsListeners.size === 0 && sharedFsRoomsUnsub) {
      sharedFsRoomsUnsub();
      sharedFsRoomsUnsub = null;
      sharedFsRoomsHasInitial = false;
      sharedFsRoomsCache.clear();
    }
  };
}

export function subscribeToAllRoomLocks(
  onUpdate: (locks: Record<string, boolean>) => void
): () => void {
  const merged: Record<string, boolean> = {};

  const emit = () => {
    onUpdate({ ...merged });
  };

  try {
    ['room_egypt', 'room_egypt2'].forEach((rId) => {
      if (localStorage.getItem(`room_lock_${rId}`) === 'true') {
        merged[rId] = true;
      }
    });
    if (Object.keys(merged).length > 0) emit();
  } catch {}

  const unsubSocket = realtimeSocket.subscribeToAllRoomLocks((locks) => {
    Object.keys(merged).forEach((k) => {
      if (!locks[k]) delete merged[k];
    });
    Object.entries(locks).forEach(([rId, val]) => {
      if (val) merged[rId] = true;
      else delete merged[rId];
    });
    emit();
  });

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      const locksRef = ref(rtdb, 'rooms_lock');
      unsubRtdb = onValue(locksRef, (snapshot) => {
        const val = snapshot.val();
        if (val && typeof val === 'object') {
          Object.entries(val).forEach(([rId, entry]: [string, any]) => {
            if (entry && entry.isLocked === true) {
              merged[rId] = true;
              try { localStorage.setItem(`room_lock_${rId}`, 'true'); } catch {}
            } else {
              delete merged[rId];
              try { localStorage.removeItem(`room_lock_${rId}`); } catch {}
            }
          });
        } else {
          Object.keys(merged).forEach((rId) => {
            delete merged[rId];
            try { localStorage.removeItem(`room_lock_${rId}`); } catch {}
          });
        }
        emit();
      });
    } catch {}
  }

  const unsubFirestore = subscribeSharedFirestoreRooms((docsById) => {
    docsById.forEach((data, roomId) => {
      if (typeof data?.isLocked === 'boolean') {
        if (data.isLocked) {
          merged[roomId] = true;
          try { localStorage.setItem(`room_lock_${roomId}`, 'true'); } catch {}
        } else {
          delete merged[roomId];
          try { localStorage.removeItem(`room_lock_${roomId}`); } catch {}
        }
      }
    });
    emit();
  });

  const handleBroadcast = (e: MessageEvent) => {
    if (e.data?.type === 'ROOM_LOCK_UPDATE' && e.data.roomId) {
      if (e.data.isLocked) {
        merged[e.data.roomId] = true;
      } else {
        delete merged[e.data.roomId];
      }
      emit();
    }
  };
  liveChatBus?.addEventListener('message', handleBroadcast);

  return () => {
    unsubSocket();
    if (unsubRtdb) unsubRtdb();
    if (unsubFirestore) unsubFirestore();
    liveChatBus?.removeEventListener('message', handleBroadcast);
  };
}

export const OFFICIAL_PUBLIC_ROOM_IDS = new Set(['room_egypt']);

function sanitizeRoomFirestoreValue(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeRoomFirestoreValue(item))
      .filter((item) => item !== undefined);
  }
  const out: Record<string, unknown> = {};
  Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
    const clean = sanitizeRoomFirestoreValue(v);
    if (clean !== undefined) out[k] = clean;
  });
  return out;
}

export async function saveCreatedRoomToFirestore(room: Room): Promise<boolean> {
  if (!room?.id || OFFICIAL_PUBLIC_ROOM_IDS.has(room.id)) return false;
  const now = Date.now();
  const payload = sanitizeRoomFirestoreValue({
    ...room,
    isCustomRoom: true,
    isClosed: false,
    createdAt: room.createdAt || now,
    updatedAt: now,
  }) as Room;
  if (db) {
    try {
      await setDoc(doc(db, 'rooms', room.id), payload, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `rooms/${room.id}`);
      return false;
    }
  }
  liveChatBus?.postMessage({ type: 'CREATED_ROOM_UPSERT', room: payload });
  return true;
}

export async function closeRoomInDB(roomId: string, closedBy = 'creator'): Promise<void> {
  if (!roomId || OFFICIAL_PUBLIC_ROOM_IDS.has(roomId)) return;
  const now = Date.now();
  if (db) {
    try {
      await setDoc(
        doc(db, 'rooms', roomId),
        {
          isClosed: true,
          closedAt: now,
          closedBy,
          activeUsers: 0,
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
    }
  }
  if (rtdb) {
    try {
      await set(ref(rtdb, `room_join_requests/${roomId}`), null).catch(() => {});
      await set(ref(rtdb, `rooms_presence/${roomId}`), null).catch(() => {});
    } catch {}
  }
  liveChatBus?.postMessage({ type: 'PRIVATE_ROOM_DELETED', payload: { roomId } });
}

export function subscribeToCreatedRooms(
  onRoomsChange: (createdRooms: Room[], closedRoomIds: Set<string>) => void
): () => void {
  const unsubShared = subscribeSharedFirestoreRooms((docsById) => {
    const created: Room[] = [];
    const closedIds = new Set<string>();
    docsById.forEach((data, id) => {
      if (OFFICIAL_PUBLIC_ROOM_IDS.has(id)) return;
      if (data?.isClosed === true) {
        closedIds.add(id);
        return;
      }
      if (data?.isCustomRoom === true && data?.title) {
        created.push({
          ...(data as any),
          id,
          createdAt: resolveTimestampMs(data.createdAt) ?? (Number(data.createdAt) || Date.now()),
        } as Room);
      }
    });
    created.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    onRoomsChange(created, closedIds);
  });
  return () => unsubShared();
}

// ==========================================
// 26. REALTIME HEALTH MONITOR & TOP 10 LEADERBOARD
// ==========================================
export function subscribeToRealtimeFirestoreHealth(
  onHealth: (health: { ok: boolean; latencyMs: number; projectId: string; timestamp: number }) => void
): () => void {
  if (!db || isFirestoreQuotaExceeded) {
    onHealth({ ok: false, latencyMs: 0, projectId: firebaseConfig.projectId, timestamp: Date.now() });
    return () => {};
  }

  const start = Date.now();
  const statsDocRef = doc(db, 'stats', 'visitors');
  return onSnapshot(
    statsDocRef,
    { includeMetadataChanges: true },
    (snap) => {
      onHealth({
        ok: true,
        latencyMs: Math.max(1, Date.now() - start),
        projectId: firebaseConfig.projectId,
        timestamp: Date.now(),
      });
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, 'stats/visitors');
      onHealth({
        ok: false,
        latencyMs: Math.max(1, Date.now() - start),
        projectId: firebaseConfig.projectId,
        timestamp: Date.now(),
      });
    }
  );
}


// ==========================================
// 27. LIVE ROOM LAST MESSAGES, GIFT STATS, PROFILE SYNC PROPAGATION & APP UPDATE NOTICES
// ==========================================

export type RoomLastMessageMap = Record<string, { senderName: string; content: string; type?: string; timestamp: number }>;

export function subscribeToAllRoomLastMessages(
  onUpdate: (lastMessages: RoomLastMessageMap) => void
): () => void {
  const merged: RoomLastMessageMap = {};
  let disposed = false;

  const emit = () => {
    if (disposed) return;
    const out: RoomLastMessageMap = {};
    const pendingDecrypts: Promise<void>[] = [];
    Object.entries(merged).forEach(([rId, entry]) => {
      if (!entry) return;
      if (isEncryptedPayload(entry.content)) {
        const scopeId = `room:${rId}`;
        const cached = tryDecryptChatTextSync(entry.content, scopeId);
        if (cached) {
          out[rId] = { ...entry, content: cached };
        } else {
          const rawEnc = entry.content;
          pendingDecrypts.push(
            decryptChatText(rawEnc, scopeId).then((plain) => {
              if (plain !== rawEnc && !disposed) {
                emit();
              }
            })
          );
          out[rId] = { ...entry, content: '🔒 رسالة مشفرة' };
        }
      } else {
        out[rId] = entry;
      }
    });
    onUpdate(out);
    if (pendingDecrypts.length > 0) {
      Promise.all(pendingDecrypts).catch(() => {});
    }
  };

  const mergeEntry = (
    roomId: string,
    entry?: { senderName: string; content: string; type?: string; timestamp: number } | null
  ) => {
    if (!roomId || !entry || !entry.content) return;
    const prev = merged[roomId];
    if (!prev || (entry.timestamp || 0) >= (prev.timestamp || 0)) {
      merged[roomId] = entry;
    }
  };

  const unsubSocket = realtimeSocket.subscribeToAllRoomLastMessages((wsMap) => {
    Object.entries(wsMap).forEach(([rId, entry]) => mergeEntry(rId, entry));
    emit();
  });

  let unsubRtdbLast: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdbLast = onValue(
        ref(rtdb, 'room_last_messages'),
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([rId, entry]: [string, any]) => {
              if (entry && typeof entry === 'object' && entry.content) {
                mergeEntry(rId, {
                  senderName: String(entry.senderName || 'عضو شات مصر'),
                  content: String(entry.content),
                  type: entry.type,
                  timestamp: Number(entry.timestamp) || Date.now(),
                });
              }
            });
            emit();
          }
        },
        () => {}
      );
    } catch {}
  }

  const unsubFirestore = subscribeSharedFirestoreRooms((docsById) => {
    docsById.forEach((data, roomId) => {
      if (data?.lastMessage) mergeEntry(roomId, data.lastMessage);
    });
    emit();
  });

  const handleBroadcast = (e: MessageEvent) => {
    if (e.data?.type === 'ROOM_LAST_MESSAGE_UPDATED' && e.data.roomId && e.data.lastMessage) {
      mergeEntry(e.data.roomId, e.data.lastMessage);
      emit();
    }
  };
  liveChatBus?.addEventListener('message', handleBroadcast);

  return () => {
    disposed = true;
    unsubSocket();
    if (unsubRtdbLast) unsubRtdbLast();
    if (unsubFirestore) unsubFirestore();
    liveChatBus?.removeEventListener('message', handleBroadcast);
  };
}

export async function markRoomAsReadInDB(
  userId: string,
  roomId: string,
  lastReadAtMs?: number,
  lastMessageId?: string
): Promise<void> {
  if (!userId || !roomId) return;
  const resolvedMs = Math.max(Number(lastReadAtMs) || 0, getServerNowMs());
  const localKey = `shat_masr_room_read_cursors_${userId}`;
  try {
    const raw = localStorage.getItem(localKey);
    const parsed: Record<string, number> = raw ? JSON.parse(raw) : {};
    parsed[roomId] = Math.max(Number(parsed[roomId]) || 0, resolvedMs);
    localStorage.setItem(localKey, JSON.stringify(parsed));
  } catch {}

  liveChatBus?.postMessage({
    type: 'ROOM_READ_CURSOR_UPDATED',
    userId,
    roomId,
    lastReadAtMs: resolvedMs,
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('shat_masr_sync_event', {
        detail: { type: 'ROOM_READ_CURSOR_UPDATED', userId, roomId, lastReadAtMs: resolvedMs },
      })
    );
  }

  if (rtdb) {
    set(ref(rtdb, `users/${userId}/room_read_cursors/${roomId}`), {
      roomId,
      lastReadAtMs: resolvedMs,
      ...(lastMessageId ? { lastMessageId } : {}),
    }).catch(() => {});
  }

  if (db) {
    try {
      await setDoc(
        doc(db, 'users', userId, 'room_read_cursors', roomId),
        {
          roomId,
          lastReadAt: serverTimestamp(),
          lastReadAtMs: resolvedMs,
          ...(lastMessageId ? { lastMessageId } : {}),
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${userId}/room_read_cursors/${roomId}`);
    }
  }
}

export function subscribeToPublicRoomsUnreadCounts(
  userId: string,
  roomIds: string[],
  activeRoomId: string | null,
  onCountsChange: (counts: Record<string, number>) => void
): () => void {
  if (!userId || roomIds.length === 0) {
    onCountsChange({});
    return () => {};
  }

  // Only treat messages older than 24h as already read when a user has never opened a room yet
  const defaultMissingCursorMs = Math.max(0, getServerNowMs() - 24 * 60 * 60 * 1000);
  const localKey = `shat_masr_room_read_cursors_${userId}`;
  const cursors: Record<string, number> = {};
  const fsCursors: Record<string, number> = {};
  const rtdbCursors: Record<string, number> = {};
  const recentLocalReadBumps: Record<string, { ts: number; at: number }> = {};
  try {
    const raw = localStorage.getItem(localKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        Object.entries(parsed).forEach(([rId, ts]) => {
          const n = Number(ts);
          if (Number.isFinite(n) && n > 0) cursors[rId] = n;
        });
      }
    }
  } catch {}

  const fsRoomMessagesMap = new Map<string, Message[]>();
  const rtdbRoomMessagesMap = new Map<string, Message[]>();
  const deletedIdsByRoom = new Map<string, Set<string>>();
  roomIds.forEach((rId) => {
    deletedIdsByRoom.set(rId, readDeletedIdsStorage(`shat_masr_deleted_room_msgs_${rId}`));
  });
  let cursorsReady = !db && !rtdb;

  const syncMergedCursors = () => {
    roomIds.forEach((rId) => {
      const bump = recentLocalReadBumps[rId];
      const fsVal = fsCursors[rId] || 0;
      const rtdbVal = rtdbCursors[rId] || 0;
      const bestRemote = Math.max(fsVal, rtdbVal);
      if (bump && Date.now() - bump.at < 15000) {
        cursors[rId] = Math.max(bestRemote, bump.ts, cursors[rId] || 0);
      } else if (bestRemote > 0) {
        cursors[rId] = Math.max(bestRemote, cursors[rId] || 0);
      }
    });
    try {
      localStorage.setItem(localKey, JSON.stringify(cursors));
    } catch {}
  };

  const recomputeAndEmit = () => {
    if (!cursorsReady) return;
    const now = getServerNowMs();
    const counts: Record<string, number> = {};
    roomIds.forEach((rId) => {
      if (activeRoomId && rId === activeRoomId) {
        counts[rId] = 0;
        return;
      }
      const cursorMs = cursors[rId] && cursors[rId] > 0 ? cursors[rId] : defaultMissingCursorMs;
      const mergedById = new Map<string, Message>();
      (rtdbRoomMessagesMap.get(rId) || []).forEach((m) => {
        if (m?.id) mergedById.set(m.id, m);
      });
      (fsRoomMessagesMap.get(rId) || []).forEach((m) => {
        if (m?.id) mergedById.set(m.id, m);
      });
      const deletedSet = deletedIdsByRoom.get(rId);
      let unread = 0;
      mergedById.forEach((m) => {
        if (!m) return;
        if (deletedSet && deletedSet.has(m.id)) return;
        if (m.type === 'join' || m.type === 'system_welcome') return;
        if (m.isPrivate || m.type === 'private') return;
        if (m.senderId === userId) return;
        if (m.expiresAt && m.expiresAt <= now) return;
        const ts = resolveTimestampMs(m.createdAt) ?? resolveTimestampMs(m.timestamp) ?? 0;
        if (ts > cursorMs) {
          unread += 1;
        }
      });
      if (unread > 0) {
        counts[rId] = unread;
      }
    });
    onCountsChange(counts);
  };

  let unsubCursors: (() => void) | null = null;
  let unsubRtdbCursors: (() => void) | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  const unsubRooms: (() => void)[] = [];

  fallbackTimer = setTimeout(() => {
    if (!cursorsReady) {
      cursorsReady = true;
      recomputeAndEmit();
    }
  }, 1200);

  if (db && !isFirestoreQuotaExceeded) {
    try {
      unsubCursors = onSnapshot(
        query(collection(db, 'users', userId, 'room_read_cursors'), limit(30)),
        (snap) => {
          snap.docs.forEach((d) => {
            const data = d.data({ serverTimestamps: 'estimate' }) || {};
            const rId = String(data.roomId || d.id);
            const serverMs = resolveTimestampMs(data.lastReadAt) ?? 0;
            const localMs = Number(data.lastReadAtMs) || 0;
            const bestMs = Math.max(serverMs, localMs);
            if (bestMs > (fsCursors[rId] || 0)) {
              fsCursors[rId] = bestMs;
            }
          });
          syncMergedCursors();
          cursorsReady = true;
          recomputeAndEmit();
        },
        (err) => {
          cursorsReady = true;
          recomputeAndEmit();
          handleFirestoreError(err, OperationType.LIST, `users/${userId}/room_read_cursors`);
        }
      );
    } catch {
      cursorsReady = true;
    }
  }

  if (rtdb) {
    try {
      unsubRtdbCursors = onValue(
        ref(rtdb, `users/${userId}/room_read_cursors`),
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([rId, raw]: [string, any]) => {
              const bestMs = Number(raw?.lastReadAtMs ?? raw) || 0;
              if (bestMs > (rtdbCursors[rId] || 0)) {
                rtdbCursors[rId] = bestMs;
              }
            });
          }
          syncMergedCursors();
          cursorsReady = true;
          recomputeAndEmit();
        },
        () => {}
      );
    } catch {}

    roomIds.forEach((roomId) => {
      if (!rtdb || !roomId) return;
      try {
        const roomRtdbQ = rtdbQuery(
          ref(rtdb, `messages/${roomId}`),
          orderByChild('timestamp'),
          limitToLast(60)
        );
        const unsubRtdbRoom = onValue(
          roomRtdbQ,
          (snap) => {
            const val = snap.val();
            const mapped: Message[] = [];
            if (val && typeof val === 'object') {
              Object.entries(val).forEach(([mId, raw]: [string, any]) => {
                if (!raw || typeof raw !== 'object') return;
                mapped.push(mapRtdbRoomMessage(roomId, mId, raw));
              });
            }
            rtdbRoomMessagesMap.set(roomId, mapped);
            recomputeAndEmit();
          },
          () => {}
        );
        unsubRooms.push(unsubRtdbRoom);
      } catch {}
    });
  }

  const handleCursorEvent = (detail: any) => {
    if (
      detail?.type === 'ROOM_READ_CURSOR_UPDATED' &&
      detail?.userId === userId &&
      detail?.roomId &&
      typeof detail?.lastReadAtMs === 'number'
    ) {
      const nextVal = Math.max(cursors[detail.roomId] || 0, detail.lastReadAtMs);
      cursors[detail.roomId] = nextVal;
      recentLocalReadBumps[detail.roomId] = { ts: nextVal, at: Date.now() };
      recomputeAndEmit();
    }
  };
  const handleBus = (e: MessageEvent) => handleCursorEvent(e.data);
  const handleCustomSync = (e: Event) => handleCursorEvent((e as CustomEvent)?.detail);

  liveChatBus?.addEventListener('message', handleBus);
  if (typeof window !== 'undefined') {
    window.addEventListener('shat_masr_sync_event', handleCustomSync);
  }

  recomputeAndEmit();

  return () => {
    if (fallbackTimer) clearTimeout(fallbackTimer);
    if (unsubCursors) unsubCursors();
    if (unsubRtdbCursors) unsubRtdbCursors();
    unsubRooms.forEach((u) => {
      try {
        u();
      } catch {}
    });
    liveChatBus?.removeEventListener('message', handleBus);
    if (typeof window !== 'undefined') {
      window.removeEventListener('shat_masr_sync_event', handleCustomSync);
    }
  };
}

export async function recordGiftRecipientStats(recipientId: string, giftCost: number): Promise<void> {
  if (!recipientId) return;
  const ratingGain = Math.max(10, Math.round((Number(giftCost) || 0) / 2));

  if (db) {
    try {
      await setDoc(
        doc(db, 'users', recipientId),
        {
          giftsReceivedCount: increment(1),
          ratingPoints: increment(ratingGain),
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    } catch {}
  }

  if (rtdb) {
    try {
      const userSnap = await get(ref(rtdb, `users/${recipientId}`));
      if (userSnap.exists()) {
        const d = userSnap.val();
        await update(ref(rtdb, `users/${recipientId}`), {
          giftsReceivedCount: (Number(d.giftsReceivedCount) || 0) + 1,
          ratingPoints: (Number(d.ratingPoints) || 0) + ratingGain
        });
      }
    } catch {}
  }
}

export async function distributeGiftCoinsAtomic(params: {
  senderId: string;
  senderName: string;
  recipientId?: string;
  recipientName?: string;
  giftCost: number;
  giftName: string;
  isFreeTrialOrOwner?: boolean;
}): Promise<{ recipientShare: number; ownerCut: number }> {
  const cost = Math.max(0, Math.floor(Number(params.giftCost) || 0));
  const shouldCreditCoins = !params.isFreeTrialOrOwner && cost > 0;
  const recipientShare = shouldCreditCoins ? Math.floor(cost * 0.8) : 0;
  const ownerCut = shouldCreditCoins ? Math.max(0, cost - recipientShare) : 0;
  const ratingGain = Math.max(10, Math.round(cost / 2));
  const now = getServerNowMs();

  if (params.recipientId && params.recipientId !== params.senderId) {
    if (db) {
      try {
        const updates: Record<string, any> = {
          giftsReceivedCount: increment(1),
          ratingPoints: increment(ratingGain),
          updatedAt: serverTimestamp(),
        };
        if (recipientShare > 0) {
          updates.coins = increment(recipientShare);
        }
        await setDoc(doc(db, 'users', params.recipientId), updates, { merge: true });
      } catch {}
    }
    if (rtdb) {
      try {
        const snap = await get(ref(rtdb, `users/${params.recipientId}`));
        if (snap.exists()) {
          const d = snap.val();
          await update(ref(rtdb, `users/${params.recipientId}`), {
            giftsReceivedCount: (Number(d.giftsReceivedCount) || 0) + 1,
            ratingPoints: (Number(d.ratingPoints) || 0) + ratingGain,
            ...(recipientShare > 0 ? { coins: (Number(d.coins) || 0) + recipientShare } : {}),
          });
        }
      } catch {}
    }
  }

  if (ownerCut > 0 && db) {
    try {
      const ownerSnap = await getDocs(
        query(collection(db, 'users'), where('email', '==', PRIMARY_OWNER_EMAIL), limit(1))
      );
      if (!ownerSnap.empty) {
        const ownerDoc = ownerSnap.docs[0];
        if (ownerDoc.id !== params.senderId && ownerDoc.id !== params.recipientId) {
          await setDoc(
            doc(db, 'users', ownerDoc.id),
            { coins: increment(ownerCut), updatedAt: serverTimestamp() },
            { merge: true }
          );
        } else if (ownerDoc.id === params.recipientId && recipientShare > 0) {
          // Owner was recipient too: credit remaining 20%
          await setDoc(
            doc(db, 'users', ownerDoc.id),
            { coins: increment(ownerCut), updatedAt: serverTimestamp() },
            { merge: true }
          );
        }
      }

      const txId = `gift_tx_${now}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'transactions', txId), {
        id: txId,
        type: 'gift_commission',
        giftName: params.giftName,
        senderId: params.senderId,
        senderName: params.senderName,
        recipientId: params.recipientId || null,
        recipientName: params.recipientName || null,
        grossCost: cost,
        recipientShare,
        ownerCut,
        createdAt: now,
      });
    } catch {}
  }

  return { recipientShare, ownerCut };
}

export interface OwnerAuditLedgersSnapshot {
  freeTrials: Array<Record<string, any>>;
  referrals: Array<Record<string, any>>;
  transactions: Array<Record<string, any>>;
}

export function subscribeToOwnerAuditLedgers(
  callback: (data: OwnerAuditLedgersSnapshot) => void
): () => void {
  if (!db) {
    callback({ freeTrials: [], referrals: [], transactions: [] });
    return () => {};
  }
  const trialsById = new Map<string, Record<string, any>>();
  const state: OwnerAuditLedgersSnapshot = {
    freeTrials: [],
    referrals: [],
    transactions: [],
  };
  const emit = () => {
    state.freeTrials = Array.from(trialsById.values());
    callback({ ...state });
  };

  const unsubTrials = onSnapshot(
    query(collection(db, 'freeTrials'), limit(100)),
    (snap) => {
      snap.docs.forEach((d) => trialsById.set(d.id, { id: d.id, ...d.data() }));
      emit();
    },
    () => {}
  );
  const unsubStarterTrials = onSnapshot(
    query(collection(db, 'starter_trials'), limit(100)),
    (snap) => {
      snap.docs.forEach((d) => {
        if (!trialsById.has(d.id)) {
          const data = d.data() || {};
          const feat = String(data.feature || 'starter');
          trialsById.set(d.id, {
            id: d.id,
            ...data,
            trials: { [feat]: { used: true, usedAt: Number(data.consumedAt) || 0 } },
          });
        }
      });
      emit();
    },
    () => {}
  );
  const unsubReferrals = onSnapshot(
    query(collection(db, 'referrals'), orderBy('createdAt', 'desc'), limit(100)),
    (snap) => {
      state.referrals = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    () => {}
  );
  const unsubTransactions = onSnapshot(
    query(collection(db, 'transactions'), orderBy('createdAt', 'desc'), limit(100)),
    (snap) => {
      state.transactions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    () => {}
  );

  return () => {
    unsubTrials();
    unsubStarterTrials();
    unsubReferrals();
    unsubTransactions();
  };
}

export async function propagateUserIdentityAcrossApp(user: User): Promise<void> {
  if (!user?.id) return;
  await syncUserProfileToFirebase(user);
  realtimeSocket.updateProfile(user);

  // Sync local caches immediately so forum & stories reflect new name without reload
  try {
    const rawForum = localStorage.getItem(LOCAL_FORUM_KEY);
    if (rawForum) {
      const posts: ForumPost[] = JSON.parse(rawForum);
      let changed = false;
      const updated = posts.map((p) => {
        const nextLikedUsers = p.likedUsers && p.likedUsers[user.id]
          ? { ...p.likedUsers, [user.id]: { ...p.likedUsers[user.id], name: user.name, avatar: user.avatar || '' } }
          : p.likedUsers;
        if (p.authorId === user.id || nextLikedUsers !== p.likedUsers) {
          changed = true;
          return p.authorId === user.id
            ? {
                ...p,
                authorName: user.name,
                authorAvatar: user.avatar || '',
                authorVipBadge: user.vipBadge || '',
                authorRole: user.role || 'member',
                likedUsers: nextLikedUsers,
              }
            : { ...p, likedUsers: nextLikedUsers };
        }
        return p;
      });
      if (changed) {
        localStorage.setItem(LOCAL_FORUM_KEY, JSON.stringify(updated));
        liveChatBus?.postMessage({ type: 'FORUM_POSTS_CHANGED' });
      }
    }
  } catch {}

  try {
    const rawStories = localStorage.getItem(LOCAL_STORIES_KEY);
    if (rawStories) {
      const stories: StoryItem[] = JSON.parse(rawStories);
      let changed = false;
      const updated = stories.map((s) => {
        if (s.userId === user.id) {
          changed = true;
          return {
            ...s,
            userName: user.name,
            userAvatar: user.avatar || '',
            userRole: user.role || 'member',
          };
        }
        return s;
      });
      if (changed) {
        localStorage.setItem(LOCAL_STORIES_KEY, JSON.stringify(updated));
        liveChatBus?.postMessage({ type: 'STORIES_CHANGED' });
      }
    }
  } catch {}

  if (db) {
    await Promise.allSettled([
      // 1. Update user's forum posts + recent comments authored by user
      (async () => {
        try {
          const q = query(collection(db!, 'forum_posts'), where('authorId', '==', user.id), limit(30));
          const snap = await getDocs(q);
          await Promise.allSettled(
            snap.docs.map((d) =>
              updateDoc(d.ref, {
                authorName: user.name,
                authorAvatar: user.avatar || '',
                authorVipBadge: user.vipBadge || '',
                authorRole: user.role || 'member'
              })
            )
          );
        } catch {}
      })(),
      // 2. Update user's active stories
      (async () => {
        try {
          const sq = query(collection(db!, 'stories'), where('userId', '==', user.id), limit(20));
          const sSnap = await getDocs(sq);
          await Promise.allSettled(
            sSnap.docs.map((d) =>
              updateDoc(d.ref, {
                userName: user.name,
                userAvatar: user.avatar || '',
                userRole: user.role || 'member'
              })
            )
          );
        } catch {}
      })(),
      // 3. Update active speaker seats / ownership display in rooms
      (async () => {
        try {
          const rSnap = await getDocs(query(collection(db!, 'rooms'), limit(30)));
          await Promise.allSettled(
            rSnap.docs.map(async (rDoc) => {
              const rData = rDoc.data() as any;
              let needsUpdate = false;
              const patch: Record<string, any> = {};
              if (Array.isArray(rData.speakers)) {
                const updatedSpeakers = rData.speakers.map((sp: any) => {
                  if (sp && sp.userId === user.id) {
                    needsUpdate = true;
                    return {
                      ...sp,
                      userName: user.name,
                      userAvatar: user.avatar || '',
                      vipBadge: user.vipBadge || '',
                      role: user.role || 'member'
                    };
                  }
                  return sp;
                });
                if (needsUpdate) patch.speakers = updatedSpeakers;
              }
              if (needsUpdate) {
                await updateDoc(rDoc.ref, patch);
              }
            })
          );
        } catch {}
      })(),
    ]);
  }
}

export interface AppUpdateNotice {
  version: string;
  message: string;
  pushedBy: string;
  timestamp: number;
}

export async function pushAppUpdateNotice(
  pushedBy: string,
  customMessage?: string
): Promise<AppUpdateNotice> {
  const notice: AppUpdateNotice = {
    version: `v${Date.now()}`,
    message:
      (customMessage || '').trim() ||
      'يتوفر تحديث جديد الآن لتطبيق شات مصر! اضغط تحديث للحصول على أحدث التحسينات.',
    pushedBy: pushedBy || 'الإدارة',
    timestamp: Date.now()
  };

  realtimeSocket.sendAppUpdateNotice(notice);

  if (rtdb) {
    try {
      await set(ref(rtdb, 'app_config/version'), notice);
    } catch {}
  }

  if (db) {
    try {
      await setDoc(doc(db, 'app_config', 'version'), notice, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'app_config/version');
    }
  }

  return notice;
}

export function subscribeToAppUpdateNotices(
  onNotice: (notice: AppUpdateNotice) => void
): () => void {
  const mountTime = Date.now();
  let lastSeenVersion = '';

  const deliver = (notice?: AppUpdateNotice | null) => {
    if (!notice || !notice.version || notice.version === lastSeenVersion) return;
    // Only notify on live updates pushed around or after client load (within 60s grace)
    if ((notice.timestamp || 0) < mountTime - 60_000) return;
    lastSeenVersion = notice.version;
    onNotice(notice);
  };

  const unsubSocket = realtimeSocket.subscribeToAppUpdateNotices((notice) => deliver(notice));

  let unsubFirestore: (() => void) | null = null;
  if (db) {
    try {
      unsubFirestore = onSnapshot(
        doc(db, 'app_config', 'version'),
        (snap) => {
          if (snap.exists()) {
            deliver(snap.data() as AppUpdateNotice);
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, 'app_config/version');
        }
      );
    } catch {}
  }

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdb = onValue(ref(rtdb, 'app_config/version'), (snap) => {
        const val = snap.val();
        if (val) deliver(val as AppUpdateNotice);
      });
    } catch {}
  }

  return () => {
    unsubSocket();
    if (unsubFirestore) unsubFirestore();
    if (unsubRtdb) unsubRtdb();
  };
}

// ==========================================
// 20. CROSS-DEVICE RELIABLE WEBRTC CALL SIGNALING (Firestore + RTDB Relay)
// ==========================================
export async function sendFirestoreCallSignal(targetUserId: string, signal: any): Promise<void> {
  if (!targetUserId || !signal) return;
  const signalId = signal.signalId || `sig_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = getServerNowMs();
  const rawPayload = {
    ...signal,
    signalId,
    targetUserId,
    createdAt: now,
    createdAtMs: now,
    expiresAt: now + 90_000,
  };
  let sanitizedPayload: Record<string, any> = rawPayload;
  try {
    sanitizedPayload = JSON.parse(JSON.stringify(rawPayload));
  } catch {}

  const tasks: Promise<any>[] = [];
  if (rtdb) {
    tasks.push(
      set(ref(rtdb, `call_signals/${targetUserId}/${signalId}`), sanitizedPayload).catch(() => {})
    );
  }
  if (db) {
    tasks.push(
      setDoc(doc(db, 'users', targetUserId, 'call_signals', signalId), sanitizedPayload).catch((err) => {
        handleFirestoreError(err, OperationType.WRITE, `users/${targetUserId}/call_signals/${signalId}`);
      })
    );
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export async function deleteFirestoreCallSignal(userId: string, signalId: string): Promise<void> {
  if (!userId || !signalId) return;
  if (db) {
    deleteDoc(doc(db, 'users', userId, 'call_signals', signalId)).catch(() => {});
  }
  if (rtdb) {
    remove(ref(rtdb, `call_signals/${userId}/${signalId}`)).catch(() => {});
  }
}

export interface LocalActiveCallInfo {
  callId: string;
  userId: string;
  peerId: string;
  callType: 'audio' | 'video';
  expiresAt?: number;
}

const CALL_ACTIVE_TTL_MS = 65_000;

let activeLocalCallSession: LocalActiveCallInfo | null = null;

function isActiveCallRecordFresh(val: any, now: number): boolean {
  if (!val || typeof val !== 'object' || !val.isActive || !val.callId) return false;
  const updatedAt = Number(val.updatedAt || 0);
  const expiresAt = Number(val.expiresAt || 0);
  if (expiresAt > 0 && expiresAt <= now) return false;
  if (updatedAt > 0 && now - updatedAt > CALL_ACTIVE_TTL_MS) return false;
  if (!updatedAt && !expiresAt) return false;
  return true;
}

export function getLocalActiveCall(): LocalActiveCallInfo | null {
  if (
    activeLocalCallSession &&
    activeLocalCallSession.expiresAt &&
    activeLocalCallSession.expiresAt <= Date.now()
  ) {
    activeLocalCallSession = null;
  }
  return activeLocalCallSession;
}

export async function registerLocalActiveCall(
  callId: string,
  userId: string,
  peerId: string,
  callType: 'audio' | 'video'
): Promise<void> {
  if (!callId || !userId) return;
  activeLocalCallSession = {
    callId,
    userId,
    peerId,
    callType,
    expiresAt: Date.now() + CALL_ACTIVE_TTL_MS,
  };
  const now = getServerNowMs();
  const payload = {
    callId,
    userId,
    peerId,
    callType,
    isActive: true,
    updatedAt: now,
    expiresAt: now + CALL_ACTIVE_TTL_MS,
  };
  const tasks: Promise<any>[] = [];
  if (rtdb) {
    const activeRef = ref(rtdb, `call_signals/${userId}/_active`);
    try {
      onDisconnect(activeRef).remove().catch(() => {});
    } catch {}
    tasks.push(set(activeRef, payload).catch(() => {}));
  }
  if (db) {
    tasks.push(
      setDoc(doc(db, 'users', userId, 'call_signals', '_active'), payload).catch(() => {})
    );
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export async function refreshLocalActiveCall(callId: string, userId: string): Promise<void> {
  if (!callId || !userId) return;
  if (!activeLocalCallSession || activeLocalCallSession.callId !== callId) return;
  activeLocalCallSession.expiresAt = Date.now() + CALL_ACTIVE_TTL_MS;
  const now = getServerNowMs();
  const payload = {
    callId,
    userId,
    peerId: activeLocalCallSession.peerId,
    callType: activeLocalCallSession.callType,
    isActive: true,
    updatedAt: now,
    expiresAt: now + CALL_ACTIVE_TTL_MS,
  };
  const tasks: Promise<any>[] = [];
  if (rtdb) {
    tasks.push(set(ref(rtdb, `call_signals/${userId}/_active`), payload).catch(() => {}));
  }
  if (db) {
    tasks.push(setDoc(doc(db, 'users', userId, 'call_signals', '_active'), payload).catch(() => {}));
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export async function unregisterLocalActiveCall(callId: string, userId: string): Promise<void> {
  if (activeLocalCallSession && (!callId || activeLocalCallSession.callId === callId)) {
    activeLocalCallSession = null;
  }
  if (!userId) return;
  const tasks: Promise<any>[] = [];
  if (rtdb) {
    const activeRef = ref(rtdb, `call_signals/${userId}/_active`);
    try {
      onDisconnect(activeRef).cancel().catch(() => {});
    } catch {}
    tasks.push(remove(activeRef).catch(() => {}));
  }
  if (db) {
    tasks.push(deleteDoc(doc(db, 'users', userId, 'call_signals', '_active')).catch(() => {}));
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export async function checkTargetUserInCall(
  targetUserId: string,
  callerUserId?: string
): Promise<boolean> {
  if (!targetUserId) return false;
  const now = getServerNowMs();

  const withTimeout = <T,>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
    Promise.race([
      promise,
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
    ]);

  let firestoreChecked = false;
  let firestoreVal: any = null;

  if (db) {
    try {
      const snap = await withTimeout(
        getDoc(doc(db, 'users', targetUserId, 'call_signals', '_active')),
        1800,
        null
      );
      if (snap !== null) {
        firestoreChecked = true;
        firestoreVal = snap.exists() ? snap.data() : null;
      }
    } catch {}
  }

  if (firestoreChecked) {
    if (!firestoreVal) {
      // Firestore has no active call for target; clean up any stale RTDB _active leftover
      if (rtdb) {
        remove(ref(rtdb, `call_signals/${targetUserId}/_active`)).catch(() => {});
      }
      return false;
    }
    if (!isActiveCallRecordFresh(firestoreVal, now)) {
      unregisterLocalActiveCall(String(firestoreVal.callId || ''), targetUserId).catch(() => {});
      return false;
    }
    if (callerUserId && firestoreVal.peerId && String(firestoreVal.peerId) === String(callerUserId)) {
      return false;
    }
    return true;
  }

  // Fallback to RTDB only if Firestore check failed or timed out
  if (rtdb) {
    try {
      const snap = await withTimeout(
        get(ref(rtdb, `call_signals/${targetUserId}/_active`)),
        1800,
        null
      );
      if (snap && snap.exists()) {
        const val = snap.val();
        if (!isActiveCallRecordFresh(val, now)) {
          remove(ref(rtdb, `call_signals/${targetUserId}/_active`)).catch(() => {});
          return false;
        }
        if (callerUserId && val.peerId && String(val.peerId) === String(callerUserId)) {
          return false;
        }
        return true;
      }
    } catch {}
  }

  return false;
}

export async function cleanupCallSignalsForCall(
  userId: string,
  callId: string,
  onlyTypes?: string[]
): Promise<void> {
  if (!userId || !callId) return;
  const typeFilter = onlyTypes && onlyTypes.length > 0 ? new Set(onlyTypes) : null;
  const now = getServerNowMs();
  const tasks: Promise<any>[] = [];

  const rtdbInstance = rtdb;
  if (rtdbInstance) {
    tasks.push(
      (async () => {
        try {
          const snap = await get(ref(rtdbInstance, `call_signals/${userId}`));
          if (!snap.exists()) return;
          const val = snap.val() as Record<string, any>;
          await Promise.allSettled(
            Object.entries(val).map(([key, data]) => {
              if (key === '_active') {
                if (!isActiveCallRecordFresh(data, now) || (!onlyTypes && data?.callId === callId)) {
                  return remove(ref(rtdbInstance, `call_signals/${userId}/_active`)).catch(() => {});
                }
                return Promise.resolve();
              }
              const isExpired = typeof data?.expiresAt === 'number' && data.expiresAt < now;
              if (isExpired) {
                return remove(ref(rtdbInstance, `call_signals/${userId}/${key}`)).catch(() => {});
              }
              if (data?.callId !== callId) return Promise.resolve();
              if (typeFilter && !typeFilter.has(String(data?.type || ''))) return Promise.resolve();
              return remove(ref(rtdbInstance, `call_signals/${userId}/${key}`)).catch(() => {});
            })
          );
        } catch {}
      })()
    );
  }

  const firestore = db;
  if (firestore) {
    tasks.push(
      (async () => {
        try {
          const q = query(
            collection(firestore, 'users', userId, 'call_signals'),
            where('callId', '==', callId)
          );
          const snap = await getDocs(q);
          await Promise.allSettled(
            snap.docs.map((d) => {
              const data = d.data() as any;
              if (d.id === '_active') {
                if (!isActiveCallRecordFresh(data, now) || !onlyTypes) {
                  return deleteDoc(d.ref).catch(() => {});
                }
                return Promise.resolve();
              }
              if (typeFilter && !typeFilter.has(String(data?.type || ''))) return Promise.resolve();
              return deleteDoc(d.ref).catch(() => {});
            })
          );
        } catch {}
      })()
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export function subscribeToFirestoreCallSignals(
  userId: string,
  onSignal: (signal: any) => void
): () => void {
  if (!userId) return () => {};
  const mountTs = getServerNowMs() - 25_000;
  const seenIds = new Set<string>();

  const deliver = (raw: any, fallbackId?: string) => {
    if (!raw || typeof raw !== 'object') return;
    const id = String(raw.signalId || fallbackId || '');
    if (!id || id === '_active' || seenIds.has(id)) return;
    const now = getServerNowMs();
    const createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : (typeof raw.createdAtMs === 'number' ? raw.createdAtMs : 0);
    if (typeof raw.expiresAt === 'number' && raw.expiresAt < now) {
      deleteFirestoreCallSignal(userId, id);
      return;
    }
    if (createdAt > 0 && createdAt < mountTs) return;
    seenIds.add(id);
    if (seenIds.size > 300) {
      const oldest = seenIds.values().next().value;
      if (oldest) seenIds.delete(oldest);
    }
    onSignal({ ...raw, signalId: id });
  };

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      const rtdbRef = ref(rtdb, `call_signals/${userId}`);
      unsubRtdb = onValue(rtdbRef, (snap) => {
        const val = snap.val();
        if (!val || typeof val !== 'object') return;
        Object.entries(val).forEach(([key, data]) => {
          if (key === '_active') return;
          deliver(data, key);
        });
      });
    } catch {}
  }

  let unsubFirestore: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const colRef = query(collection(db, 'users', userId, 'call_signals'), limit(20));
      unsubFirestore = onSnapshot(
        colRef,
        (snap) => {
          snap.docChanges().forEach((change) => {
            if (change.doc.id === '_active') return;
            if (change.type === 'added' || change.type === 'modified') {
              deliver(change.doc.data(), change.doc.id);
            }
          });
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `users/${userId}/call_signals`);
        }
      );
    } catch {}
  }

  return () => {
    if (unsubRtdb) unsubRtdb();
    if (unsubFirestore) unsubFirestore();
  };
}

// ==========================================
// 21. REAL-TIME SOCIAL NOTIFICATIONS (`users/{userId}/notifications`)
// ==========================================
export interface RealtimeUserNotification {
  id: string;
  targetUserId: string;
  recipientId?: string;
  ownerId?: string;
  actorId: string;
  actorName: string;
  actorAvatar?: string;
  kind:
    | 'forum_like'
    | 'forum_comment'
    | 'forum_post'
    | 'forum_mention'
    | 'story_like'
    | 'story_comment'
    | 'story'
    | 'story_view'
    | 'story_follow'
    | 'room_created'
    | 'room_reply'
    | 'friend_request'
    | 'friend_accept'
    | 'ludo_invite'
    | 'promotion'
    | 'broadcast'
    | 'admin_notice'
    | 'admin_mute'
    | 'admin_ban'
    | 'admin_kick'
    | 'admin_coins'
    | 'app_update'
    | 'info';
  type?: string;
  message: string;
  refId?: string;
  dedupeKey?: string;
  isRead?: boolean;
  read?: boolean;
  createdAt: number;
}

const ALLOWED_BELL_NOTIFICATION_KINDS = new Set<string>([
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
  'friend_reject',
  'ludo_invite',
  'promotion',
  'broadcast',
  'admin_notice',
  'admin_mute',
  'admin_ban',
  'admin_kick',
  'admin_coins',
  'app_update',
  'info',
]);

const FORUM_NOTIFICATION_KINDS = new Set<string>(['forum_like', 'forum_comment', 'forum_mention']);
const STORY_NOTIFICATION_KINDS = new Set<string>(['story_like', 'story_comment', 'story_view']);
const GENERAL_NOTIFICATION_SUB_KINDS = new Set<string>(
  Array.from(ALLOWED_BELL_NOTIFICATION_KINDS).filter(
    (k) => !FORUM_NOTIFICATION_KINDS.has(k) && !STORY_NOTIFICATION_KINDS.has(k)
  )
);

const LOCAL_NOTIFS_PREFIX = 'shat_masr_user_notifications_';
const LOCAL_FORUM_NOTIFS_PREFIX = 'shat_masr_forum_notifications_';
const LOCAL_STORY_NOTIFS_PREFIX = 'shat_masr_story_notifications_';

function readLocalNotifCache(prefix: string, userId: string): RealtimeUserNotification[] {
  if (!userId || typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${prefix}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalNotifCache(prefix: string, userId: string, list: RealtimeUserNotification[]): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${prefix}${userId}`, JSON.stringify(list.slice(0, 30)));
  } catch {}
}

function readLocalUserNotifications(userId: string): RealtimeUserNotification[] {
  return readLocalNotifCache(LOCAL_NOTIFS_PREFIX, userId);
}

function writeLocalUserNotifications(userId: string, list: RealtimeUserNotification[]): void {
  writeLocalNotifCache(LOCAL_NOTIFS_PREFIX, userId, list);
}

function getCollectionNameForKind(kind: RealtimeUserNotification['kind']): 'forum_notifications' | 'story_notifications' | 'notifications' {
  if (FORUM_NOTIFICATION_KINDS.has(kind)) return 'forum_notifications';
  if (STORY_NOTIFICATION_KINDS.has(kind)) return 'story_notifications';
  return 'notifications';
}

export async function sendUserRealtimeNotification(params: {
  targetUserId: string;
  actorId: string;
  actorName: string;
  actorAvatar?: string;
  kind: RealtimeUserNotification['kind'];
  message: string;
  refId?: string;
  dedupeKey?: string;
}): Promise<void> {
  const { targetUserId, actorId, actorName, actorAvatar = '', kind, message, refId = '', dedupeKey } = params;
  if (!targetUserId || !actorId || targetUserId === actorId || !message.trim()) return;
  const safeKey = dedupeKey ? dedupeKey.replace(/[.#$\[\]/]/g, '_').slice(0, 140) : '';
  const id = safeKey || `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const nowMs = getServerNowMs();

  const item: RealtimeUserNotification = {
    id,
    targetUserId,
    recipientId: targetUserId,
    ownerId: targetUserId,
    actorId,
    actorName,
    actorAvatar,
    kind,
    type: kind,
    message: message.trim(),
    refId,
    dedupeKey: safeKey || id,
    isRead: false,
    read: false,
    createdAt: nowMs
  };

  const subcollection = getCollectionNameForKind(kind);
  const localPrefix =
    subcollection === 'forum_notifications'
      ? LOCAL_FORUM_NOTIFS_PREFIX
      : subcollection === 'story_notifications'
      ? LOCAL_STORY_NOTIFS_PREFIX
      : LOCAL_NOTIFS_PREFIX;

  const existingLocal = readLocalNotifCache(localPrefix, targetUserId).filter((n) => n.id !== id);
  writeLocalNotifCache(localPrefix, targetUserId, [item, ...existingLocal]);
  realtimeSocket.sendUserNotification(item);

  const busType =
    subcollection === 'forum_notifications'
      ? 'USER_FORUM_NOTIFICATION'
      : subcollection === 'story_notifications'
      ? 'USER_STORY_NOTIFICATION'
      : 'USER_REALTIME_NOTIFICATION';
  liveChatBus?.postMessage({ type: busType, notification: item });

  if (typeof window !== 'undefined') {
    const winEvent =
      subcollection === 'forum_notifications'
        ? 'shatmasr:forum_notification'
        : subcollection === 'story_notifications'
        ? 'shatmasr:story_notification'
        : 'shatmasr:user_notification';
    window.dispatchEvent(new CustomEvent(winEvent, { detail: item }));
  }

  if (rtdb) {
    await set(ref(rtdb, `users/${targetUserId}/rtdb_notifications/${subcollection}/${id}`), {
      ...item,
      createdAt: nowMs,
      createdAtMs: nowMs,
    }).catch(() => {});
  }

  if (db && !isFirestoreQuotaExceeded) {
    setDoc(doc(db, 'users', targetUserId, subcollection, id), {
      ...item,
      createdAt: serverTimestamp(),
      createdAtMs: nowMs
    }).catch((err) => {
      handleFirestoreError(err, OperationType.CREATE, `users/${targetUserId}/${subcollection}/${id}`);
    });
  }
}

export async function notifyRoomMessageReply(params: {
  targetUserId: string;
  actor: User;
  roomId: string;
  roomTitle: string;
  messageId?: string;
  replyText: string;
}): Promise<void> {
  const { targetUserId, actor, roomId, roomTitle, messageId = '', replyText } = params;
  if (!targetUserId || !actor?.id || targetUserId === actor.id) return;
  const snippet = String(replyText || '').trim().slice(0, 70);
  await sendUserRealtimeNotification({
    targetUserId,
    actorId: actor.id,
    actorName: actor.name || 'عضو شات مصر',
    actorAvatar: actor.avatar || '',
    kind: 'room_reply',
    message: snippet
      ? `رد على رسالتك في ${roomTitle}: "${snippet}"`
      : `رد على رسالتك في ${roomTitle}`,
    refId: messageId ? `${roomId}::${messageId}` : roomId,
  });
}

export async function markUserNotificationsRead(
  userId: string,
  notificationIds: string[]
): Promise<void> {
  if (!userId || !notificationIds || notificationIds.length === 0) return;
  const idSet = new Set(notificationIds);
  [LOCAL_NOTIFS_PREFIX, LOCAL_FORUM_NOTIFS_PREFIX, LOCAL_STORY_NOTIFS_PREFIX].forEach((prefix) => {
    const localList = readLocalNotifCache(prefix, userId);
    if (localList.length > 0) {
      const updated = localList.map((n) => (idSet.has(n.id) ? { ...n, isRead: true, read: true } : n));
      writeLocalNotifCache(prefix, userId, updated);
    }
  });
  liveChatBus?.postMessage({
    type: 'USER_NOTIFICATIONS_MARKED_READ',
    userId,
    ids: notificationIds,
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('shatmasr:user_notifications_marked_read', {
        detail: { userId, ids: notificationIds },
      })
    );
  }

  const subcollections = ['notifications', 'forum_notifications', 'story_notifications'] as const;
  const tasks: Promise<unknown>[] = [];
  if (rtdb) {
    notificationIds.slice(0, 30).forEach((nid) => {
      subcollections.forEach((col) => {
        tasks.push(
          rtdbRunTransaction(
            ref(rtdb!, `users/${userId}/rtdb_notifications/${col}/${nid}`),
            (cur) => (cur && typeof cur === 'object' ? { ...cur, isRead: true, read: true } : cur)
          ).catch(() => {})
        );
      });
    });
  }
  const firestore = db;
  if (firestore) {
    notificationIds.slice(0, 30).forEach((nid) => {
      subcollections.forEach((col) => {
        tasks.push(
          updateDoc(doc(firestore, 'users', userId, col, nid), { isRead: true, read: true }).catch(() => {})
        );
      });
    });
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export async function deleteUserNotification(
  userId: string,
  notificationId: string
): Promise<void> {
  if (!userId || !notificationId) return;
  persistDeletedIdStorage(`shat_masr_deleted_notifs_${userId}`, notificationId, 150);
  [LOCAL_NOTIFS_PREFIX, LOCAL_FORUM_NOTIFS_PREFIX, LOCAL_STORY_NOTIFS_PREFIX].forEach((prefix) => {
    const nextLocal = readLocalNotifCache(prefix, userId).filter((n) => n.id !== notificationId);
    writeLocalNotifCache(prefix, userId, nextLocal);
  });

  liveChatBus?.postMessage({
    type: 'USER_NOTIFICATION_DELETED',
    userId,
    notificationId,
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('shatmasr:user_notification_deleted', {
        detail: { userId, notificationId },
      })
    );
  }

  const subcollections = ['notifications', 'forum_notifications', 'story_notifications'] as const;
  if (rtdb) {
    subcollections.forEach((col) => {
      remove(ref(rtdb!, `users/${userId}/rtdb_notifications/${col}/${notificationId}`)).catch(() => {});
    });
  }
  if (db) {
    const firestore = db;
    subcollections.forEach((col) => {
      deleteDoc(doc(firestore, 'users', userId, col, notificationId)).catch(() => {});
    });
  }
}

export async function clearAllUserNotifications(userId: string): Promise<void> {
  if (!userId) return;
  const delKey = `shat_masr_deleted_notifs_${userId}`;
  [LOCAL_NOTIFS_PREFIX, LOCAL_FORUM_NOTIFS_PREFIX, LOCAL_STORY_NOTIFS_PREFIX].forEach((prefix) => {
    const localList = readLocalNotifCache(prefix, userId);
    localList.forEach((n) => {
      if (n?.id) persistDeletedIdStorage(delKey, n.id, 150);
    });
    writeLocalNotifCache(prefix, userId, []);
  });

  liveChatBus?.postMessage({ type: 'USER_NOTIFICATIONS_CLEARED', userId });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('shatmasr:user_notifications_cleared', { detail: { userId } })
    );
  }

  const tasks: Promise<unknown>[] = [];
  if (rtdb) {
    tasks.push(remove(ref(rtdb, `users/${userId}/rtdb_notifications`)).catch(() => {}));
  }
  if (db) {
    const firestore = db;
    (['notifications', 'forum_notifications', 'story_notifications'] as const).forEach((col) => {
      tasks.push(
        getDocs(collection(firestore, 'users', userId, col))
          .then((snap) => {
            if (snap && !snap.empty) {
              return Promise.all(snap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
            }
          })
          .catch(() => {})
      );
    });
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

function createIsolatedNotificationSubscription(params: {
  userId: string;
  subcollection: 'notifications' | 'forum_notifications' | 'story_notifications';
  localPrefix: string;
  allowedKinds: Set<string>;
  busType: string;
  windowEvent: string;
  onUpdate: (notifications: RealtimeUserNotification[]) => void;
}): () => void {
  const { userId, subcollection, localPrefix, allowedKinds, busType, windowEvent, onUpdate } = params;
  if (!userId) return () => {};
  const listById = new Map<string, RealtimeUserNotification>();
  const locallyReadIds = new Set<string>();
  const deletedStorageKey = `shat_masr_deleted_notifs_${userId}`;
  const deletedIds = readDeletedIdsStorage(deletedStorageKey);

  const emitSorted = (persistLocal = false) => {
    const rawSorted = Array.from(listById.values())
      .filter((n) => n?.id && !deletedIds.has(n.id) && allowedKinds.has(n.kind))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const deduped: RealtimeUserNotification[] = [];
    const seenContentWindow = new Map<string, number>();
    const seenStrictKeys = new Set<string>();
    const strictDedupeKinds = new Set([
      'story',
      'story_like',
      'story_comment',
      'forum_post',
      'forum_like',
      'friend_request',
      'ludo_invite',
    ]);
    for (const item of rawSorted) {
      if (item.dedupeKey) {
        const dk = `dk::${item.dedupeKey}`;
        if (seenStrictKeys.has(dk)) continue;
        seenStrictKeys.add(dk);
      }
      const contentKey = `${item.kind}::${item.actorId || ''}::${item.refId || ''}`;
      if (strictDedupeKinds.has(item.kind) && item.refId) {
        const strictKey = `${item.kind}::${item.actorId || ''}::${item.refId}`;
        if (seenStrictKeys.has(strictKey)) continue;
        seenStrictKeys.add(strictKey);
      } else {
        const prevTs = seenContentWindow.get(contentKey);
        if (prevTs !== undefined && Math.abs(prevTs - (item.createdAt || 0)) < 15000) {
          continue;
        }
        seenContentWindow.set(contentKey, item.createdAt || 0);
      }
      deduped.push(item);
      if (deduped.length >= 25) break;
    }

    if (persistLocal) {
      writeLocalNotifCache(localPrefix, userId, deduped);
    }
    onUpdate(deduped);
  };

  readLocalNotifCache(localPrefix, userId).forEach((n) => {
    if (n?.id && !deletedIds.has(n.id) && allowedKinds.has(n.kind)) {
      if (n.isRead || n.read) locallyReadIds.add(n.id);
      listById.set(n.id, n);
    }
  });
  if (listById.size > 0) {
    emitSorted(false);
  }

  let unsubFirestore: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const q = query(
        collection(db, 'users', userId, subcollection),
        orderBy('createdAt', 'desc'),
        limit(25)
      );
      unsubFirestore = onSnapshot(
        q,
        (snap) => {
          snap.docs.forEach((d) => {
            const data = d.data() as any;
            const kind =
              data.type === 'room_created'
                ? 'room_created'
                : String(data.kind || data.type || 'info');
            if (!allowedKinds.has(kind)) return;
            const recipient = String(data.recipientId || data.ownerId || data.targetUserId || userId);
            if (recipient !== userId) return;
            const actorId = String(data.actorId || data.fromUserId || '');
            if (actorId && actorId === recipient) return;
            const id = data.id || d.id;
            if (deletedIds.has(id)) return;
            const resolvedTs = resolveTimestampMs(data.createdAt) ?? (Number(data.createdAtMs) || Date.now());
            const existing = listById.get(id);
            const isRead = Boolean(data.isRead || data.read || existing?.isRead || locallyReadIds.has(id));
            if (isRead) locallyReadIds.add(id);
            listById.set(id, {
              id,
              targetUserId: recipient,
              recipientId: recipient,
              ownerId: recipient,
              actorId,
              actorName: data.actorName || data.fromUserName || 'عضو شات مصر',
              actorAvatar: data.actorAvatar || data.fromUserAvatar || '',
              kind: kind as RealtimeUserNotification['kind'],
              type: kind,
              message: data.message || data.title || data.body || '',
              refId: data.refId || data.postId || data.storyId || data.roomId || '',
              dedupeKey: data.dedupeKey || id,
              isRead,
              read: isRead,
              createdAt: resolvedTs
            });
          });
          emitSorted(true);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `users/${userId}/${subcollection}`);
        }
      );
    } catch {}
  }

  const ingestNotification = (notif: RealtimeUserNotification | undefined, deferEmit = false): boolean => {
    const recipient = notif?.recipientId || notif?.ownerId || notif?.targetUserId;
    if (
      notif &&
      notif.id &&
      !deletedIds.has(notif.id) &&
      recipient === userId &&
      notif.actorId !== userId &&
      allowedKinds.has(notif.kind)
    ) {
      const existing = listById.get(notif.id);
      const isRead = Boolean(notif.isRead || notif.read || existing?.isRead || locallyReadIds.has(notif.id));
      if (isRead) locallyReadIds.add(notif.id);
      listById.set(notif.id, {
        ...notif,
        targetUserId: userId,
        recipientId: userId,
        ownerId: userId,
        isRead,
        read: isRead,
      });
      if (!deferEmit) {
        emitSorted(true);
      }
      return true;
    }
    return false;
  };

  const applyMarkedRead = (targetId: string | undefined, ids: unknown) => {
    if (targetId !== userId || !Array.isArray(ids) || ids.length === 0) return;
    let changed = false;
    ids.forEach((id) => {
      if (typeof id !== 'string' || !id) return;
      locallyReadIds.add(id);
      const existing = listById.get(id);
      if (existing && !existing.isRead) {
        listById.set(id, { ...existing, isRead: true, read: true });
        changed = true;
      }
    });
    if (changed) {
      emitSorted(true);
    }
  };

  const applyDeletedNotif = (targetId: string | undefined, notificationId: unknown) => {
    if (targetId !== userId || typeof notificationId !== 'string' || !notificationId) return;
    deletedIds.add(notificationId);
    persistDeletedIdStorage(deletedStorageKey, notificationId, 150);
    if (listById.delete(notificationId)) {
      emitSorted(true);
    }
  };

  const applyClearedNotifs = (targetId: string | undefined) => {
    if (targetId !== userId) return;
    Array.from(listById.keys()).forEach((id) => {
      deletedIds.add(id);
      persistDeletedIdStorage(deletedStorageKey, id, 150);
    });
    listById.clear();
    emitSorted(true);
  };

  const unsubSocket = realtimeSocket.subscribeToUserNotifications((notif) => {
    ingestNotification(notif as RealtimeUserNotification | undefined);
  });

  const handleBus = (e: MessageEvent) => {
    if (e.data?.type === busType) {
      ingestNotification(e.data?.notification as RealtimeUserNotification | undefined);
    } else if (e.data?.type === 'USER_NOTIFICATIONS_MARKED_READ') {
      applyMarkedRead(e.data?.userId, e.data?.ids);
    } else if (e.data?.type === 'USER_NOTIFICATION_DELETED') {
      applyDeletedNotif(e.data?.userId, e.data?.notificationId);
    } else if (e.data?.type === 'USER_NOTIFICATIONS_CLEARED') {
      applyClearedNotifs(e.data?.userId);
    }
  };
  const handleWindowEvent = (e: Event) => {
    ingestNotification((e as CustomEvent<RealtimeUserNotification>).detail);
  };
  const handleWindowMarkedRead = (e: Event) => {
    const detail = (e as CustomEvent<{ userId?: string; ids?: string[] }>).detail;
    applyMarkedRead(detail?.userId, detail?.ids);
  };
  const handleWindowDeleted = (e: Event) => {
    const detail = (e as CustomEvent<{ userId?: string; notificationId?: string }>).detail;
    applyDeletedNotif(detail?.userId, detail?.notificationId);
  };
  const handleWindowCleared = (e: Event) => {
    const detail = (e as CustomEvent<{ userId?: string }>).detail;
    applyClearedNotifs(detail?.userId);
  };
  liveChatBus?.addEventListener('message', handleBus);
  if (typeof window !== 'undefined') {
    window.addEventListener(windowEvent, handleWindowEvent);
    window.addEventListener('shatmasr:user_notifications_marked_read', handleWindowMarkedRead);
    window.addEventListener('shatmasr:user_notification_deleted', handleWindowDeleted);
    window.addEventListener('shatmasr:user_notifications_cleared', handleWindowCleared);
  }

  let unsubRtdbNotifs: (() => void) | null = null;
  const rtdbSeenIds = new Set<string>();
  if (rtdb) {
    try {
      unsubRtdbNotifs = onValue(
        ref(rtdb, `users/${userId}/rtdb_notifications/${subcollection}`),
        (snap) => {
          const val = snap.val();
          const currentRtdbIds = new Set<string>();
          let anyChanged = false;
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([key, raw]: [string, any]) => {
              if (raw && typeof raw === 'object') {
                const nid = String(raw.id || key);
                currentRtdbIds.add(nid);
                rtdbSeenIds.add(nid);
                if (ingestNotification({ ...raw, id: nid } as RealtimeUserNotification, true)) {
                  anyChanged = true;
                }
              }
            });
          }
          Array.from(rtdbSeenIds).forEach((prevId) => {
            if (!currentRtdbIds.has(prevId)) {
              rtdbSeenIds.delete(prevId);
              if (listById.delete(prevId)) {
                anyChanged = true;
              }
            }
          });
          if (anyChanged) {
            emitSorted(true);
          }
        },
        () => {}
      );
    } catch {}
  }

  return () => {
    if (unsubFirestore) unsubFirestore();
    if (unsubRtdbNotifs) unsubRtdbNotifs();
    unsubSocket();
    liveChatBus?.removeEventListener('message', handleBus);
    if (typeof window !== 'undefined') {
      window.removeEventListener(windowEvent, handleWindowEvent);
      window.removeEventListener('shatmasr:user_notifications_marked_read', handleWindowMarkedRead);
      window.removeEventListener('shatmasr:user_notification_deleted', handleWindowDeleted);
      window.removeEventListener('shatmasr:user_notifications_cleared', handleWindowCleared);
    }
  };
}

// Dedicated, isolated onSnapshot listener for Forum like & comment notifications
export function subscribeToForumNotifications(
  userId: string,
  onUpdate: (notifications: RealtimeUserNotification[]) => void
): () => void {
  return createIsolatedNotificationSubscription({
    userId,
    subcollection: 'forum_notifications',
    localPrefix: LOCAL_FORUM_NOTIFS_PREFIX,
    allowedKinds: FORUM_NOTIFICATION_KINDS,
    busType: 'USER_FORUM_NOTIFICATION',
    windowEvent: 'shatmasr:forum_notification',
    onUpdate,
  });
}

// Dedicated, isolated onSnapshot listener for Story like & comment notifications
export function subscribeToStoryNotifications(
  userId: string,
  onUpdate: (notifications: RealtimeUserNotification[]) => void
): () => void {
  return createIsolatedNotificationSubscription({
    userId,
    subcollection: 'story_notifications',
    localPrefix: LOCAL_STORY_NOTIFS_PREFIX,
    allowedKinds: STORY_NOTIFICATION_KINDS,
    busType: 'USER_STORY_NOTIFICATION',
    windowEvent: 'shatmasr:story_notification',
    onUpdate,
  });
}

// General user notifications listener (friend requests, ludo invites, stories, forum posts, room replies, admin notices)
export function subscribeToUserNotifications(
  userId: string,
  onUpdate: (notifications: RealtimeUserNotification[]) => void
): () => void {
  return createIsolatedNotificationSubscription({
    userId,
    subcollection: 'notifications',
    localPrefix: LOCAL_NOTIFS_PREFIX,
    allowedKinds: GENERAL_NOTIFICATION_SUB_KINDS,
    busType: 'USER_REALTIME_NOTIFICATION',
    windowEvent: 'shatmasr:user_notification',
    onUpdate,
  });
}

// ==========================================
// 31. ROOM INVITATIONS & OWNER JOIN REQUESTS (Dedicated onSnapshot listeners)
// ==========================================
export interface RoomInvitation {
  id: string;
  roomId: string;
  roomTitle: string;
  isPrivate?: boolean;
  fromUserId: string;
  fromUserName: string;
  fromUserAvatar?: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
}

export async function sendRoomInvitation(params: {
  roomId: string;
  roomTitle: string;
  isPrivate?: boolean;
  fromUser: User;
  targetUserId: string;
}): Promise<boolean> {
  const { roomId, roomTitle, isPrivate, fromUser, targetUserId } = params;
  if (!roomId || !fromUser?.id || !targetUserId || fromUser.id === targetUserId) return false;
  const now = getServerNowMs();
  const inviteId = `rinv_${roomId}_${fromUser.id}_${now}`;
  const payload: RoomInvitation = {
    id: inviteId,
    roomId,
    roomTitle: roomTitle || 'غرفة الدردشة',
    isPrivate: Boolean(isPrivate),
    fromUserId: fromUser.id,
    fromUserName: fromUser.name || 'عضو شات مصر',
    fromUserAvatar: fromUser.avatar || '',
    status: 'pending',
    createdAt: now,
  };

  if (db) {
    try {
      await setDoc(doc(db, 'users', targetUserId, 'room_invites', inviteId), {
        ...payload,
        createdAtMs: now,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${targetUserId}/room_invites/${inviteId}`);
    }
  }

  liveChatBus?.postMessage({
    type: 'ROOM_INVITE_SENT',
    targetUserId,
    invite: payload,
  });

  return true;
}

export function subscribeToRoomInvitations(
  userId: string,
  onInvites: (invites: RoomInvitation[]) => void
): () => void {
  if (!userId) return () => {};
  const byId = new Map<string, RoomInvitation>();

  const emitSorted = () => {
    const list = Array.from(byId.values())
      .filter((inv) => inv.status === 'pending')
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    onInvites(list);
  };

  let unsubFirestoreRoomInvites: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const q = query(
        collection(db, 'users', userId, 'room_invites'),
        where('status', '==', 'pending'),
        limit(20)
      );
      unsubFirestoreRoomInvites = onSnapshot(
        q,
        (snap) => {
          const activeIds = new Set<string>();
          snap.docs.forEach((d) => {
            const data = d.data() as any;
            const id = data.id || d.id;
            activeIds.add(id);
            byId.set(id, {
              id,
              roomId: String(data.roomId || ''),
              roomTitle: String(data.roomTitle || 'غرفة الدردشة'),
              isPrivate: Boolean(data.isPrivate),
              fromUserId: String(data.fromUserId || ''),
              fromUserName: String(data.fromUserName || 'عضو شات مصر'),
              fromUserAvatar: data.fromUserAvatar || '',
              status: (data.status || 'pending') as RoomInvitation['status'],
              createdAt: resolveTimestampMs(data.createdAt) ?? (Number(data.createdAtMs) || Date.now()),
            });
          });
          Array.from(byId.keys()).forEach((k) => {
            if (!activeIds.has(k)) byId.delete(k);
          });
          emitSorted();
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `users/${userId}/room_invites`);
        }
      );
    } catch {}
  }

  const handleBus = (e: MessageEvent) => {
    if (e.data?.type === 'ROOM_INVITE_SENT' && e.data?.targetUserId === userId && e.data?.invite) {
      const inv = e.data.invite as RoomInvitation;
      byId.set(inv.id, inv);
      emitSorted();
    }
  };
  liveChatBus?.addEventListener('message', handleBus);

  return () => {
    if (unsubFirestoreRoomInvites) unsubFirestoreRoomInvites();
    liveChatBus?.removeEventListener('message', handleBus);
  };
}

export async function respondToRoomInvitation(
  userId: string,
  inviteId: string,
  status: 'accepted' | 'declined',
  roomId?: string
): Promise<void> {
  if (!userId || !inviteId) return;
  if (db) {
    try {
      await setDoc(
        doc(db, 'users', userId, 'room_invites', inviteId),
        { status, respondedAt: Date.now() },
        { merge: true }
      );
      if (status === 'accepted' && roomId) {
        await setDoc(
          doc(db, 'rooms', roomId),
          { allowedUserIds: arrayUnion(userId) },
          { merge: true }
        ).catch(() => {});
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${userId}/room_invites/${inviteId}`);
    }
  }
  if (rtdb && status === 'accepted' && roomId) {
    set(ref(rtdb, `rooms_allowed/${roomId}/${userId}`), true).catch(() => {});
  }
}

export function subscribeToOwnerRoomJoinRequests(
  ownerId: string,
  onRequests: (reqs: OwnerRoomJoinRequest[]) => void
): () => void {
  if (!ownerId || !db || isFirestoreQuotaExceeded) return () => {};
  let unsubFirestoreOwnerJoinReqs: (() => void) | null = null;
  try {
    const q = query(
      collection(db, 'users', ownerId, 'room_join_requests'),
      where('status', '==', 'pending'),
      limit(20)
    );
    unsubFirestoreOwnerJoinReqs = onSnapshot(
      q,
      (snap) => {
        const list: OwnerRoomJoinRequest[] = snap.docs
          .map((d) => {
            const data = d.data() as any;
            return {
              id: data.id || d.id,
              roomId: String(data.roomId || ''),
              roomTitle: String(data.roomTitle || 'غرفتك'),
              ownerId: String(data.ownerId || ownerId),
              userId: String(data.userId || ''),
              userName: String(data.userName || 'عضو شات مصر'),
              userAvatar: data.userAvatar || '',
              requestedAt: resolveTimestampMs(data.createdAt) ?? (Number(data.requestedAt) || Date.now()),
              status: (data.status || 'pending') as OwnerRoomJoinRequest['status'],
            };
          })
          .sort((a, b) => (b.requestedAt || 0) - (a.requestedAt || 0));
        onRequests(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${ownerId}/room_join_requests`);
      }
    );
  } catch {}
  return () => {
    if (unsubFirestoreOwnerJoinReqs) unsubFirestoreOwnerJoinReqs();
  };
}

// ==========================================
// 26. SERVER-VERIFIED CLOUD FUNCTION ACTIONS (Owner Moderation + Ludo Coin Rewards)
// ==========================================
const CLOUD_FUNCTIONS_BASE_URL =
  ((typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_CLOUD_FUNCTIONS_BASE_URL) as string | undefined) ||
  `https://us-central1-${firebaseConfig.projectId}.cloudfunctions.net`;

export type OwnerModerationActionType =
  | 'set_role'
  | 'set_ban'
  | 'set_mute'
  | 'set_verified'
  | 'adjust_coins';

export async function callOwnerModerationApi(params: {
  targetUserId: string;
  action: OwnerModerationActionType;
  payload: Record<string, unknown>;
}): Promise<{
  success: boolean;
  auditLogId?: string;
  updates?: Record<string, unknown>;
  error?: string;
}> {
  if (!auth?.currentUser) {
    return { success: false, error: 'يجب تسجيل الدخول بحساب المالك الموثق عبر Google أولاً' };
  }
  const callerEmail = (auth.currentUser.email || '').toLowerCase().trim();
  if (callerEmail !== PRIMARY_OWNER_EMAIL.toLowerCase() || auth.currentUser.emailVerified === false) {
    return { success: false, error: 'غير مصرح — هذه الصلاحية محصورة لحساب المالك الموثق فقط' };
  }

  const postJsonEndpoint = async (url: string, idToken: string, bodyObj: Record<string, unknown>) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(bodyObj),
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) {
      throw new Error(`HTTP ${res.status} non-JSON response from ${url}`);
    }
    const data = await res.json().catch(() => ({}));
    return { res, data };
  };

  try {
    const idToken = await auth.currentUser.getIdToken(true);
    let endpointRes: { res: Response; data: any } | null = null;
    try {
      endpointRes = await postJsonEndpoint('/api/owner/moderation', idToken, params);
    } catch {
      endpointRes = await postJsonEndpoint(`${CLOUD_FUNCTIONS_BASE_URL}/ownerModerationAction`, idToken, params);
    }

    if (endpointRes && endpointRes.res.ok && endpointRes.data?.success) {
      const data = endpointRes.data;
      if (data.updates && typeof data.updates === 'object') {
        if (params.action === 'adjust_coins') {
          const amt = Math.max(0, Math.floor(Number(params.payload?.amount) || 0));
          const mode = (params.payload?.mode as 'add' | 'deduct' | 'set') || 'add';
          await adminAdjustUserCoins(params.targetUserId, amt, mode, auth.currentUser.displayName || 'المالك').catch(() => {});
        } else {
          await adminUpdateUser(params.targetUserId, data.updates as Partial<User>).catch(() => {});
        }
      }
      return {
        success: true,
        auditLogId: data.auditLogId,
        updates: data.updates,
      };
    }

    throw new Error(endpointRes?.data?.error || `HTTP ${endpointRes?.res?.status || 500}`);
  } catch (err: any) {
    // Fallback to direct Firestore/RTDB/WS moderation if Express proxy & Cloud Function are unreachable
    try {
      const updates: Record<string, unknown> = { updatedAt: getServerNowMs() };
      if (params.action === 'adjust_coins') {
        const amt = Math.max(0, Math.floor(Number(params.payload?.amount) || 0));
        const mode = (params.payload?.mode as 'add' | 'deduct' | 'set') || 'add';
        const res = await adminAdjustUserCoins(params.targetUserId, amt, mode, auth.currentUser?.displayName || 'المالك');
        return { success: res.success, updates: { coins: res.newCoins } };
      }
      if (params.action === 'set_role') Object.assign(updates, params.payload);
      if (params.action === 'set_ban') {
        updates.isBanned = Boolean(params.payload?.isBanned);
        updates.bannedUntil = params.payload?.bannedUntil ?? null;
        updates.banReason = params.payload?.banReason || '';
      }
      if (params.action === 'set_mute') updates.isMuted = Boolean(params.payload?.isMuted);
      if (params.action === 'set_verified') updates.verified = Boolean(params.payload?.verified);
      await adminUpdateUser(params.targetUserId, updates as Partial<User>);
      return { success: true, updates };
    } catch (innerErr: any) {
      return {
        success: false,
        error: innerErr?.message || err?.message || 'تعذر تنفيذ إجراء المالك',
      };
    }
  }
}

export async function claimVerifiedLudoWinCoinsApi(params: {
  hostId: string;
  matchId: string;
}): Promise<{
  success: boolean;
  alreadyAwarded?: boolean;
  awardedCoins?: number;
  nextCoins?: number;
  error?: string;
}> {
  if (!auth?.currentUser) {
    return { success: false, error: 'يتطلب توثيق حساب Google لاستلام كوينز الفوز من السيرفر' };
  }
  const postLudoJson = async (url: string, idToken: string) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ ...params, userId: auth!.currentUser!.uid }),
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) {
      throw new Error(`HTTP ${res.status} non-JSON response from ${url}`);
    }
    const data = await res.json().catch(() => ({}));
    return { res, data };
  };
  try {
    const idToken = await auth.currentUser.getIdToken(true);
    let result: { res: Response; data: any } | null = null;
    try {
      result = await postLudoJson('/api/ludo/award-coins', idToken);
    } catch {
      result = await postLudoJson(`${CLOUD_FUNCTIONS_BASE_URL}/awardLudoMatchCoins`, idToken);
    }
    const { res, data } = result;
    if (!res.ok || !data?.success) {
      return {
        success: false,
        error: data?.error || `تعذر التحقق من مكافأة اللودو (${res.status})`,
      };
    }
    return {
      success: true,
      alreadyAwarded: Boolean(data.alreadyAwarded),
      awardedCoins: Number(data.awardedCoins) || 0,
      nextCoins: typeof data.nextCoins === 'number' ? data.nextCoins : undefined,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'تعذر الاتصال بالسيرفر للتحقق من مكافأة اللودو',
    };
  }
}

// ==========================================
// 27. ADMIN GLOBAL TICKER ANNOUNCEMENTS (Firestore + REST + WS)
// ==========================================
export interface AdminTickerPayload {
  id: string;
  text: string;
  category?: 'promotion' | 'announcement' | 'alert';
  senderName?: string;
  active: boolean;
  createdAt: number;
  expiresAt?: number | null;
}

const LOCAL_TICKER_KEY = 'shat_masr_admin_ticker_v1';

export function subscribeToAdminTicker(onUpdate: (ticker: AdminTickerPayload | null) => void): () => void {
  const isTickerValid = (t: AdminTickerPayload | null): t is AdminTickerPayload => {
    if (!t || !t.active || !t.text || !t.text.trim()) return false;
    if (typeof t.expiresAt === 'number' && t.expiresAt > 0 && t.expiresAt <= getServerNowMs()) return false;
    return true;
  };

  try {
    const raw = localStorage.getItem(LOCAL_TICKER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AdminTickerPayload;
      onUpdate(isTickerValid(parsed) ? parsed : null);
    }
  } catch {}

  fetchWithFirebaseAuth('/api/admin/ticker')
    .then((r) => (r.ok ? r.json() : null))
    .then((res) => {
      if (res?.ok) {
        const next = isTickerValid(res.ticker) ? res.ticker : null;
        try {
          if (next) localStorage.setItem(LOCAL_TICKER_KEY, JSON.stringify(next));
          else localStorage.removeItem(LOCAL_TICKER_KEY);
        } catch {}
        onUpdate(next);
      }
    })
    .catch(() => {});

  const unsubSocket = realtimeSocket.subscribeToAdminTicker((ticker) => {
    const next = isTickerValid(ticker) ? ticker : null;
    try {
      if (next) localStorage.setItem(LOCAL_TICKER_KEY, JSON.stringify(next));
      else localStorage.removeItem(LOCAL_TICKER_KEY);
    } catch {}
    onUpdate(next);
  });

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdb = onValue(
        ref(rtdb, 'app_config/admin_ticker'),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.val() as AdminTickerPayload;
          const next = isTickerValid(data) ? data : null;
          try {
            if (next) localStorage.setItem(LOCAL_TICKER_KEY, JSON.stringify(next));
            else localStorage.removeItem(LOCAL_TICKER_KEY);
          } catch {}
          onUpdate(next);
        },
        () => {}
      );
    } catch {}
  }

  let unsubFs: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      unsubFs = onSnapshot(
        doc(db, 'admin_ticker', 'current'),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data() as AdminTickerPayload;
          const next = isTickerValid(data) ? data : null;
          try {
            if (next) localStorage.setItem(LOCAL_TICKER_KEY, JSON.stringify(next));
            else localStorage.removeItem(LOCAL_TICKER_KEY);
          } catch {}
          onUpdate(next);
        },
        () => {}
      );
    } catch {}
  }

  return () => {
    unsubSocket();
    if (unsubRtdb) unsubRtdb();
    if (unsubFs) unsubFs();
  };
}

export async function publishAdminTicker(payload: {
  text: string;
  category?: 'promotion' | 'announcement' | 'alert';
  senderName?: string;
  senderId?: string;
  durationMinutes?: number;
}): Promise<AdminTickerPayload> {
  const now = getServerNowMs();
  const durMin = Math.max(0, Number(payload.durationMinutes) || 0);
  const ticker: AdminTickerPayload = {
    id: `tkr_${now}_${Math.random().toString(36).slice(2, 6)}`,
    text: payload.text.trim(),
    category: payload.category || 'announcement',
    senderName: payload.senderName || 'الإدارة',
    active: true,
    createdAt: now,
    expiresAt: durMin > 0 ? now + durMin * 60_000 : null,
  };
  try {
    localStorage.setItem(LOCAL_TICKER_KEY, JSON.stringify(ticker));
  } catch {}
  realtimeSocket.sendAdminTickerUpdate(ticker);
  if (rtdb) {
    set(ref(rtdb, 'app_config/admin_ticker'), ticker).catch(() => {});
  }
  await fetchWithFirebaseAuth('/api/admin/ticker', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticker }),
  }).catch(() => {});
  if (db) {
    setDoc(doc(db, 'admin_ticker', 'current'), ticker).catch(() => {});
  }
  if (rtdb) {
    set(ref(rtdb, 'app_config/admin_ticker'), ticker).catch(() => {});
  }
  writeAdminLog({
    action: 'publish_admin_ticker',
    actorId: payload.senderId || currentAuthUid || 'system_admin',
    actorName: payload.senderName || 'الإدارة العليا',
    details: ticker.text,
  }).catch(() => {});
  return ticker;
}

export async function stopAdminTicker(actor?: { id?: string; name?: string }): Promise<void> {
  try {
    localStorage.removeItem(LOCAL_TICKER_KEY);
  } catch {}
  realtimeSocket.sendAdminTickerUpdate(null);
  await fetchWithFirebaseAuth('/api/admin/ticker', { method: 'DELETE' }).catch(() => {});
  if (db) {
    setDoc(doc(db, 'admin_ticker', 'current'), { active: false, text: '', updatedAt: getServerNowMs() }).catch(() => {});
  }
  if (rtdb) {
    set(ref(rtdb, 'app_config/admin_ticker'), { active: false, text: '', updatedAt: getServerNowMs() }).catch(() => {});
  }
  writeAdminLog({
    action: 'stop_admin_ticker',
    actorId: actor?.id || currentAuthUid || 'system_admin',
    actorName: actor?.name || 'الإدارة العليا',
    details: 'إيقاف الشريط الإخباري الإداري',
  }).catch(() => {});
}

// Leaderboard, TicTacToe, and Ludo services live in src/modules/games/ and src/modules/ludo/

export async function checkStarterPerkUsed(userId: string, deviceId: string): Promise<boolean> {
  if (typeof window !== 'undefined') {
    if (
      localStorage.getItem(`shat_masr_starter_perk_used_u_${userId}`) === '1' ||
      localStorage.getItem(`shat_masr_starter_perk_used_d_${deviceId}`) === '1'
    ) {
      return true;
    }
  }
  if (!db) return false;
  try {
    const keys = [
      userId ? `uid_${userId}` : '',
      deviceId ? `dev_${deviceId}` : '',
    ].filter(Boolean);
    const snaps = await Promise.all([
      ...keys.map((k) => getDoc(doc(db!, 'starter_trials', k)).catch(() => null)),
      ...keys.map((k) => getDoc(doc(db!, 'freeTrials', k)).catch(() => null)),
    ]);
    const used = snaps.some((s) => Boolean(s && s.exists()));
    if (used && typeof window !== 'undefined') {
      if (userId) localStorage.setItem(`shat_masr_starter_perk_used_u_${userId}`, '1');
      if (deviceId) localStorage.setItem(`shat_masr_starter_perk_used_d_${deviceId}`, '1');
    }
    return used;
  } catch {
    return false;
  }
}

export async function consumeStarterPerk(
  userId: string,
  deviceId: string,
  feature: string
): Promise<boolean> {
  if (!userId && !deviceId) return false;
  if (typeof window !== 'undefined') {
    if (userId) localStorage.setItem(`shat_masr_starter_perk_used_u_${userId}`, '1');
    if (deviceId) localStorage.setItem(`shat_masr_starter_perk_used_d_${deviceId}`, '1');
  }
  if (!db) return true;
  try {
    const now = Date.now();
    const writes: Promise<any>[] = [];
    if (userId) {
      writes.push(
        setDoc(doc(db, 'starter_trials', `uid_${userId}`), {
          userId,
          deviceId,
          feature,
          consumedAt: now,
        })
      );
      writes.push(
        setDoc(
          doc(db, 'freeTrials', `uid_${userId}`),
          {
            userId,
            deviceId,
            trials: { [feature]: { used: true, usedAt: now } },
            updatedAt: now,
          },
          { merge: true }
        )
      );
    }
    if (deviceId) {
      writes.push(
        setDoc(doc(db, 'starter_trials', `dev_${deviceId}`), {
          userId,
          deviceId,
          feature,
          consumedAt: now,
        })
      );
      writes.push(
        setDoc(
          doc(db, 'freeTrials', `dev_${deviceId}`),
          {
            userId,
            deviceId,
            trials: { [feature]: { used: true, usedAt: now } },
            updatedAt: now,
          },
          { merge: true }
        )
      );
    }
    await Promise.all(writes);
    return true;
  } catch {
    return false;
  }
}

export async function notifyFriendsRoomCreated(creator: User, room: Room): Promise<void> {
  if (!creator?.id || !room?.id || !db) return;
  try {
    const friendsSnap = await getDocs(collection(db, 'users', creator.id, 'friends')).catch(() => null);
    if (!friendsSnap || friendsSnap.empty) return;
    const notifId = `room_create_${room.id}`;
    const nowMs = getServerNowMs();
    const msgText = `أنشأ صديقك ${creator.name || 'صديقك'} غرفة، أرسل له طلب انضمام`;
    const batch = writeBatch(db);
    let count = 0;

    friendsSnap.docs.forEach((fDoc) => {
      const fData = fDoc.data() || {};
      const friendId = String(fData.friendId || fDoc.id || '').trim();
      if (!friendId || friendId === creator.id) return;
      const item: RealtimeUserNotification = {
        id: notifId,
        targetUserId: friendId,
        recipientId: friendId,
        ownerId: friendId,
        actorId: creator.id,
        actorName: creator.name || 'صديقك',
        actorAvatar: creator.avatar || '',
        kind: 'room_created',
        type: 'room_created',
        message: msgText,
        refId: room.id,
        isRead: false,
        read: false,
        createdAt: nowMs,
      };
      realtimeSocket.sendUserNotification(item);
      const refDoc = doc(db!, 'users', friendId, 'notifications', notifId);
      batch.set(
        refDoc,
        {
          ...item,
          roomId: room.id,
          createdAt: serverTimestamp(),
          createdAtMs: nowMs,
        },
        { merge: true }
      );
      count++;
    });

    if (count > 0) {
      await batch.commit().catch(() => {});
    }
  } catch {}
}

export async function getForumPostById(postId: string): Promise<ForumPost | null> {
  if (!postId) return null;
  const deleted = readDeletedIdsStorage(DELETED_FORUM_KEY);
  if (deleted.has(postId)) return null;
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'forum_posts', postId));
      if (!snap.exists()) return null;
      const data = snap.data({ serverTimestamps: 'estimate' }) || {};
      const createdAt =
        resolveTimestampMs(data.createdAtMs) ??
        resolveTimestampMs(data.createdAt) ??
        resolveTimestampMs(data.timestamp) ??
        0;
      if (createdAt > 0 && getServerNowMs() - createdAt > FORUM_POST_TTL_MS) {
        return null;
      }
      return { id: snap.id, ...data, createdAt } as ForumPost;
    } catch {
      return null;
    }
  }
  return null;
}

export async function getStoryById(storyId: string): Promise<StoryItem | null> {
  if (!storyId) return null;
  const deleted = readDeletedIdsStorage(DELETED_STORIES_KEY);
  if (deleted.has(storyId)) return null;
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'stories', storyId));
      if (!snap.exists()) return null;
      const data = snap.data() as any;
      const createdAt = resolveTimestampMs(data.createdAt) ?? getServerNowMs();
      const expiresAt = resolveTimestampMs(data.expiresAt) ?? (createdAt + 86400000);
      if (expiresAt <= getServerNowMs()) {
        return null;
      }
      return { id: snap.id, ...data, createdAt, expiresAt } as StoryItem;
    } catch {
      return null;
    }
  }
  return null;
}

export async function blockUserInDB(
  currentUserId: string,
  targetUserId: string
): Promise<string[]> {
  if (!currentUserId || !targetUserId || currentUserId === targetUserId) return [];
  const localKey = `shat_masr_blocked_users_${currentUserId}`;
  let nextList: string[] = [];
  try {
    const raw = localStorage.getItem(localKey);
    const prev: string[] = raw ? JSON.parse(raw) : [];
    nextList = Array.from(new Set([...prev, targetUserId]));
    localStorage.setItem(localKey, JSON.stringify(nextList));
  } catch {
    nextList = [targetUserId];
  }
  if (db) {
    try {
      await setDoc(
        doc(db, 'users', currentUserId),
        { blockedUsers: arrayUnion(targetUserId), updatedAt: serverTimestamp() },
        { merge: true }
      );
      const snap = await getDoc(doc(db, 'users', currentUserId));
      const serverList = snap.data()?.blockedUsers;
      if (Array.isArray(serverList)) nextList = serverList;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUserId}`);
    }
  }
  return nextList;
}

export async function unblockUserInDB(
  currentUserId: string,
  targetUserId: string
): Promise<string[]> {
  if (!currentUserId || !targetUserId) return [];
  const localKey = `shat_masr_blocked_users_${currentUserId}`;
  let nextList: string[] = [];
  try {
    const raw = localStorage.getItem(localKey);
    const prev: string[] = raw ? JSON.parse(raw) : [];
    nextList = prev.filter((id) => id !== targetUserId);
    localStorage.setItem(localKey, JSON.stringify(nextList));
  } catch {
    nextList = [];
  }
  if (db) {
    try {
      await setDoc(
        doc(db, 'users', currentUserId),
        { blockedUsers: arrayRemove(targetUserId), updatedAt: serverTimestamp() },
        { merge: true }
      );
      const snap = await getDoc(doc(db, 'users', currentUserId));
      const serverList = snap.data()?.blockedUsers;
      if (Array.isArray(serverList)) nextList = serverList;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUserId}`);
    }
  }
  return nextList;
}

export async function checkPeerBlockedStatus(
  currentUserId: string,
  peerId: string
): Promise<{ iBlocked: boolean; peerBlockedMe: boolean }> {
  let iBlocked = false;
  let peerBlockedMe = false;
  try {
    const raw = localStorage.getItem(`shat_masr_blocked_users_${currentUserId}`);
    const list: string[] = raw ? JSON.parse(raw) : [];
    if (list.includes(peerId)) iBlocked = true;
  } catch {}
  if (db && currentUserId && peerId) {
    try {
      const [meSnap, peerSnap] = await Promise.all([
        getDoc(doc(db, 'users', currentUserId)).catch(() => null),
        getDoc(doc(db, 'users', peerId)).catch(() => null),
      ]);
      const myBlocked: string[] = Array.isArray(meSnap?.data()?.blockedUsers) ? meSnap!.data()!.blockedUsers : [];
      const theirBlocked: string[] = Array.isArray(peerSnap?.data()?.blockedUsers) ? peerSnap!.data()!.blockedUsers : [];
      iBlocked = iBlocked || myBlocked.includes(peerId);
      peerBlockedMe = theirBlocked.includes(currentUserId);
    } catch {}
  }
  return { iBlocked, peerBlockedMe };
}

export async function recordSelfWarningAndAutoMute(
  userId: string,
  matchedWord: string
): Promise<{ warningsCount: number; autoMuted: boolean; mutedUntil?: number }> {
  if (!userId) return { warningsCount: 0, autoMuted: false };
  const localWarnKey = `shat_masr_self_warnings_${userId}`;
  let nextWarnings = 1;
  try {
    nextWarnings = (parseInt(localStorage.getItem(localWarnKey) || '0', 10) || 0) + 1;
    localStorage.setItem(localWarnKey, String(nextWarnings));
  } catch {}

  let autoMuted = nextWarnings >= 3;
  let mutedUntil = autoMuted ? getServerNowMs() + 10 * 60 * 1000 : undefined;

  if (db) {
    try {
      const userSnap = await getDoc(doc(db, 'users', userId)).catch(() => null);
      const serverWarnings = Number(userSnap?.data()?.warningsCount || 0);
      nextWarnings = Math.max(nextWarnings, serverWarnings + 1);
      try {
        localStorage.setItem(localWarnKey, String(nextWarnings));
      } catch {}
      autoMuted = nextWarnings >= 3;
      mutedUntil = autoMuted ? getServerNowMs() + 10 * 60 * 1000 : undefined;
      await adminUpdateUser(userId, {
        warningsCount: nextWarnings,
        ...(autoMuted
          ? {
              isMuted: true,
              mutedUntil,
              muteReason: `كتم تلقائي 10 دقائق بعد 3 مخالفات (${matchedWord})`,
            }
          : {}),
      });
    } catch {}
  }
  return { warningsCount: nextWarnings, autoMuted, mutedUntil };
}

export interface MyContentArchiveItem {
  id: string;
  kind: 'post' | 'story';
  title: string;
  imageUrl?: string;
  createdAt: number;
  expiresAt: number;
  isDeleted?: boolean;
}

const LOCAL_MY_ARCHIVE_PREFIX = 'shat_masr_my_content_archive_';

export async function recordMyContentArchive(
  userId: string,
  kind: 'post' | 'story',
  item: Omit<MyContentArchiveItem, 'kind'>
): Promise<void> {
  if (!userId || !item?.id) return;
  const full: MyContentArchiveItem = { ...item, kind, isDeleted: false };
  try {
    const key = `${LOCAL_MY_ARCHIVE_PREFIX}${userId}`;
    const raw = localStorage.getItem(key);
    const list: MyContentArchiveItem[] = raw ? JSON.parse(raw) : [];
    const next = [full, ...list.filter((x) => x.id !== full.id)].slice(0, 60);
    localStorage.setItem(key, JSON.stringify(next));
  } catch {}
  if (db) {
    try {
      await setDoc(doc(db, 'users', userId, 'content_archive', item.id), full, { merge: true });
    } catch {}
  }
}

export async function markMyContentArchiveDeleted(
  _kind: 'post' | 'story',
  itemId: string,
  userId?: string
): Promise<void> {
  if (!itemId) return;
  const uid = userId || currentAuthUid || (typeof window !== 'undefined' ? localStorage.getItem('arab_chat_userId') || '' : '');
  if (!uid) return;
  try {
    const key = `${LOCAL_MY_ARCHIVE_PREFIX}${uid}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      const list: MyContentArchiveItem[] = JSON.parse(raw);
      localStorage.setItem(
        key,
        JSON.stringify(list.map((x) => (x.id === itemId ? { ...x, isDeleted: true } : x)))
      );
    }
  } catch {}
  if (db) {
    try {
      await setDoc(
        doc(db, 'users', uid, 'content_archive', itemId),
        { isDeleted: true },
        { merge: true }
      );
    } catch {}
  }
}

export function subscribeToMyContentArchive(
  userId: string,
  onUpdate: (items: MyContentArchiveItem[]) => void
): () => void {
  if (!userId) {
    onUpdate([]);
    return () => {};
  }
  const itemsMap = new Map<string, MyContentArchiveItem>();
  const activePostIds = new Set<string>();
  const activeStoryIds = new Set<string>();
  let loadedLivePosts = false;
  let loadedLiveStories = false;

  const emit = () => {
    const now = getServerNowMs();
    const list = Array.from(itemsMap.values())
      .map((item) => {
        const isExpired = item.expiresAt > 0 && item.expiresAt <= now;
        const missingFromLive =
          (item.kind === 'post' && loadedLivePosts && !activePostIds.has(item.id)) ||
          (item.kind === 'story' && loadedLiveStories && !activeStoryIds.has(item.id));
        return {
          ...item,
          isDeleted: Boolean(item.isDeleted || isExpired || missingFromLive),
        };
      })
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    onUpdate(list);
  };

  try {
    const raw = localStorage.getItem(`${LOCAL_MY_ARCHIVE_PREFIX}${userId}`);
    if (raw) {
      (JSON.parse(raw) as MyContentArchiveItem[]).forEach((x) => {
        if (x?.id) itemsMap.set(x.id, x);
      });
    }
  } catch {}
  emit();

  let unsubArchive: (() => void) | null = null;
  let unsubMyPosts: (() => void) | null = null;
  let unsubMyStories: (() => void) | null = null;

  if (db && !isFirestoreQuotaExceeded) {
    try {
      unsubArchive = onSnapshot(
        query(collection(db, 'users', userId, 'content_archive'), orderBy('createdAt', 'desc'), limit(60)),
        (snap) => {
          snap.docs.forEach((d) => {
            const data = d.data() as MyContentArchiveItem;
            if (data?.id) itemsMap.set(data.id, { ...itemsMap.get(data.id), ...data });
          });
          emit();
        },
        () => {}
      );
      unsubMyPosts = onSnapshot(
        query(collection(db, 'forum_posts'), where('authorId', '==', userId), limit(40)),
        (snap) => {
          loadedLivePosts = true;
          activePostIds.clear();
          snap.docs.forEach((d) => {
            activePostIds.add(d.id);
            const data = d.data({ serverTimestamps: 'estimate' }) as any;
            const createdAt = resolveTimestampMs(data.createdAtMs) ?? resolveTimestampMs(data.createdAt) ?? Date.now();
            if (!itemsMap.has(d.id)) {
              itemsMap.set(d.id, {
                id: d.id,
                kind: 'post',
                title: String(data.text || '').slice(0, 140) || 'منشور في المنتدى',
                imageUrl: data.imageUrl || '',
                createdAt,
                expiresAt: createdAt + FORUM_POST_TTL_MS,
              });
            }
          });
          emit();
        },
        () => {}
      );
      unsubMyStories = onSnapshot(
        query(collection(db, 'stories'), where('userId', '==', userId), limit(40)),
        (snap) => {
          loadedLiveStories = true;
          activeStoryIds.clear();
          snap.docs.forEach((d) => {
            activeStoryIds.add(d.id);
            const data = d.data() as any;
            const createdAt = resolveTimestampMs(data.createdAt) ?? Date.now();
            if (!itemsMap.has(d.id)) {
              itemsMap.set(d.id, {
                id: d.id,
                kind: 'story',
                title: String(data.caption || '').slice(0, 140) || 'قصة يومية',
                imageUrl: data.imageUrl || '',
                createdAt,
                expiresAt: resolveTimestampMs(data.expiresAt) ?? createdAt + STORY_TTL_MS,
              });
            }
          });
          emit();
        },
        () => {}
      );
    } catch {}
  }

  return () => {
    unsubArchive?.();
    unsubMyPosts?.();
    unsubMyStories?.();
  };
}








