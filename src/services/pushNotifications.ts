import { getApps } from 'firebase/app';
import { getMessaging, getToken, onMessage, isSupported } from 'firebase/messaging';
import { ref, set } from 'firebase/database';
import { arrayUnion, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, firebaseConfig, rtdb } from './firebase';

let fcmInitialized = false;
let serviceWorkerMessageBound = false;
const recentBrowserNotificationKeys = new Map<string, number>();

function shouldShowBrowserNotification(key: string, now = Date.now()): boolean {
  const previous = recentBrowserNotificationKeys.get(key) || 0;
  if (now - previous < 5000) return false;
  recentBrowserNotificationKeys.set(key, now);
  if (recentBrowserNotificationKeys.size > 500) {
    for (const [savedKey, savedAt] of recentBrowserNotificationKeys) {
      if (now - savedAt > 30000) recentBrowserNotificationKeys.delete(savedKey);
    }
    while (recentBrowserNotificationKeys.size > 500) {
      const oldestKey = recentBrowserNotificationKeys.keys().next().value;
      if (!oldestKey) break;
      recentBrowserNotificationKeys.delete(oldestKey);
    }
  }
  return true;
}

export type NotificationDeepLink = {
  senderId?: string;
  openFriendRequests?: boolean;
  requestId?: string;
  roomId?: string;
  groupId?: string;
  openForum?: boolean;
  storyId?: string;
  ludoMatchId?: string;
};

function getPersistentPushDeviceKey(): string {
  try {
    let key = localStorage.getItem('shat_masr_device_id');
    if (!key) {
      key = `dev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      localStorage.setItem('shat_masr_device_id', key);
    }
    return key.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  } catch {
    return 'web_default';
  }
}

export async function saveUserFcmToken(uid: string, token: string): Promise<void> {
  if (!uid || !token) return;
  const deviceKey = getPersistentPushDeviceKey();
  try {
    localStorage.setItem('shat_masr_fcm_token', token);
  } catch {}

  // Persist per-device token to RTDB /users/{uid}/fcmTokens/{deviceKey} (works for all signed-in & guest profiles)
  if (rtdb) {
    await set(ref(rtdb, `private_fcm_tokens/${uid}/${deviceKey}`), {
      token,
      deviceId: deviceKey,
      platform: 'web',
      updatedAt: Date.now(),
    }).catch(() => {});
  }

  // Persist to Firestore private/fcm only when Firebase Auth UID matches uid (obeys firestore.rules isOwnerDocId)
  if (db && auth?.currentUser?.uid === uid) {
    await setDoc(
      doc(db, 'users', uid, 'private', 'fcm'),
      {
        token,
        latestToken: token,
        tokens: arrayUnion(token),
        deviceId: deviceKey,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ).catch(() => {});
  }
}

/**
 * Registers /firebase-messaging-sw.js, initializes Firebase Messaging if supported,
 * and falls back cleanly to standard Web Notification API when FCM is unavailable.
 */
export async function initExternalPushNotifications(
  onForegroundPayload?: (payload: { title: string; body: string; data?: NotificationDeepLink }) => void,
  onDeepLinkClick?: (data: NotificationDeepLink) => void,
  userId?: string
): Promise<{ supported: boolean; permission: NotificationPermission | 'unsupported'; token?: string | null }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { supported: false, permission: 'unsupported', token: null };
  }

  if ('serviceWorker' in navigator && !serviceWorkerMessageBound) {
    serviceWorkerMessageBound = true;
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'NOTIFICATION_CLICK' && event.data.data && onDeepLinkClick) {
        onDeepLinkClick(event.data.data);
      }
    });
  }

  let swRegistration: ServiceWorkerRegistration | undefined;
  if ('serviceWorker' in navigator) {
    try {
      const fcmScope = '/firebase-cloud-messaging-push-scope';
      const existingReg = await navigator.serviceWorker.getRegistration(fcmScope);
      swRegistration = existingReg || await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: fcmScope });
      const activeSw = swRegistration.active || swRegistration.installing || swRegistration.waiting;
      if (activeSw) {
        activeSw.postMessage({ type: 'INIT_FCM_CONFIG', config: firebaseConfig });
      }
      navigator.serviceWorker.ready
        .then((readyReg) => {
          readyReg.active?.postMessage({ type: 'INIT_FCM_CONFIG', config: firebaseConfig });
        })
        .catch(() => {});
    } catch (err) {
      console.warn('[Push] SW registration notice:', err);
    }
  }

  try {
    const fcmSupported = await isSupported();
    if (fcmSupported && getApps().length > 0) {
      const messaging = getMessaging(getApps()[0]);

      if (!fcmInitialized) {
        fcmInitialized = true;
        onMessage(messaging, (payload) => {
          const title = payload.notification?.title || 'شات مصر';
          const body = payload.notification?.body || 'لديك إشعار جديد';
          if (onForegroundPayload) {
            onForegroundPayload({ title, body, data: (payload.data as any) || {} });
          }
        });
      }

      if (Notification.permission === 'granted') {
        try {
          if ('serviceWorker' in navigator) {
            const readyReg = await Promise.race<ServiceWorkerRegistration | undefined>([
              navigator.serviceWorker.ready.catch(() => swRegistration),
              new Promise<ServiceWorkerRegistration | undefined>((resolve) => setTimeout(() => resolve(swRegistration), 2200)),
            ]);
            if (readyReg) swRegistration = readyReg;
          }
          const vapidKey = (import.meta as any)?.env?.VITE_FIREBASE_VAPID_KEY || undefined;
          const token = await getToken(messaging, {
            serviceWorkerRegistration: swRegistration,
            ...(vapidKey ? { vapidKey } : {}),
          }).catch(() => null);
          if (token) {
            localStorage.setItem('shat_masr_fcm_token', token);
            if (userId) {
              const fsMatched = auth?.currentUser?.uid === userId ? 1 : 0;
              const syncKey = `${userId}::${token}::fs=${fsMatched}`;
              const lastSynced = sessionStorage.getItem('shat_masr_fcm_synced');
              if (lastSynced !== syncKey) {
                await saveUserFcmToken(userId, token);
                try {
                  sessionStorage.setItem('shat_masr_fcm_synced', syncKey);
                } catch {}
              }
            }
          }
          return { supported: true, permission: Notification.permission, token };
        } catch {
          return { supported: true, permission: Notification.permission, token: null };
        }
      }

      return { supported: true, permission: Notification.permission, token: null };
    }
  } catch (err) {
    console.warn('[Push] FCM check notice:', err);
  }

  return { supported: true, permission: Notification.permission, token: null };
}

export async function requestPushNotificationPermission(userId?: string): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      await initExternalPushNotifications(undefined, undefined, userId);
    }
    return result;
  } catch {
    return Notification.permission;
  }
}

export function triggerExternalBrowserNotification(
  title: string,
  body: string,
  data?: NotificationDeepLink,
  onClick?: (data?: NotificationDeepLink) => void
) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  // A single event may arrive through WebSocket, Firebase and the service worker.
  // Collapse identical deliveries briefly without suppressing later messages.
  const stableEventId = data?.requestId || data?.ludoMatchId || data?.storyId || data?.groupId;
  const dedupKey = stableEventId
    ? `${stableEventId}:${title}`
    : `${data?.senderId || ''}:${title}:${body}`;
  if (!shouldShowBrowserNotification(dedupKey)) return;

  const notifTag = data?.senderId
    ? `dm_${data.senderId}`
    : data?.openFriendRequests
    ? `freq_${data.requestId || 'incoming'}`
    : data?.ludoMatchId
    ? `ludo_${data.ludoMatchId}`
    : data?.groupId
    ? `group_${data.groupId}`
    : data?.roomId
    ? `room_${data.roomId}`
    : data?.storyId
    ? `story_${data.storyId}`
    : 'shat_masr_alert';

  const showViaNotification = () => {
    try {
      const n = new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        dir: 'rtl',
        lang: 'ar',
        tag: notifTag,
      });
      n.onclick = () => {
        try {
          window.focus();
          if (onClick) onClick(data);
        } catch {}
        n.close();
      };
    } catch {}
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then((reg) => {
        if (reg && typeof reg.showNotification === 'function') {
          reg.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            dir: 'rtl',
            lang: 'ar',
            tag: notifTag,
            data: data || {}
          }).catch(() => showViaNotification());
        } else {
          showViaNotification();
        }
      })
      .catch(() => showViaNotification());
  } else {
    showViaNotification();
  }
}
