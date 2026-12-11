/* Firebase Cloud Messaging Service Worker for شات مصر */
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');


const FCM_CFG_CACHE = 'shat-masr-fcm-cfg-v1';
const FCM_CFG_KEY = '/__fcm_cfg__.json';

function computeNotificationTag(data) {
  if (!data || typeof data !== 'object') return 'shat_masr_push';
  if (data.openFriendRequests) return `freq_${data.requestId || 'incoming'}`;
  if (data.senderId) return `dm_${data.senderId}`;
  if (data.ludoMatchId) return `ludo_${data.ludoMatchId}`;
  if (data.groupId) return `group_${data.groupId}`;
  if (data.roomId) return `room_${data.roomId}`;
  if (data.storyId) return `story_${data.storyId}`;
  if (data.refId) return `ref_${data.refId}`;
  return 'shat_masr_push';
}

function initFirebaseMessagingWithConfig(cfg) {
  if (!cfg || !cfg.apiKey || !cfg.projectId) return;
  try {
    if (!firebase.apps.length) {
      firebase.initializeApp(cfg);
      const messaging = firebase.messaging();
      messaging.onBackgroundMessage((payload) => {
        const title = payload?.notification?.title || payload?.data?.title || 'شات مصر';
        const body = payload?.notification?.body || payload?.data?.body || 'لديك رسالة أو إشعار جديد';
        const data = payload?.data || {};
        const tag = computeNotificationTag(data);
        return self.registration.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          data,
          tag,
          renotify: true,
          dir: 'rtl',
          lang: 'ar',
        });
      });
    }
  } catch {}
}

async function persistFirebaseConfig(cfg) {
  try {
    const cache = await caches.open(FCM_CFG_CACHE);
    await cache.put(
      FCM_CFG_KEY,
      new Response(JSON.stringify(cfg), {
        headers: { 'Content-Type': 'application/json' },
      })
    );
  } catch {}
}

async function ensureFirebaseInitFromCache() {
  if (firebase.apps.length) return;
  try {
    const cache = await caches.open(FCM_CFG_CACHE);
    const res = await cache.match(FCM_CFG_KEY);
    if (res) {
      const cfg = await res.json();
      initFirebaseMessagingWithConfig(cfg);
    }
  } catch {}
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    ensureFirebaseInitFromCache().then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'INIT_FCM_CONFIG' && event.data.config) {
    initFirebaseMessagingWithConfig(event.data.config);
    event.waitUntil(persistFirebaseConfig(event.data.config));
  }
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  event.waitUntil(
    (async () => {
      await ensureFirebaseInitFromCache();
      try {
        const payload = event.data.json();
        const title = payload?.notification?.title || payload?.data?.title || payload?.title || 'شات مصر';
        const body = payload?.notification?.body || payload?.data?.body || payload?.body || 'لديك رسالة جديدة في شات مصر';
        const data = payload?.data || {};
        const tag = computeNotificationTag(data);
        await self.registration.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          data,
          tag,
          renotify: true,
          dir: 'rtl',
          lang: 'ar',
        });
      } catch {}
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification?.data || {};
  const targetUrl = data.openFriendRequests
    ? `/?friendRequests=1`
    : data.senderId
    ? `/?chatWith=${encodeURIComponent(data.senderId)}`
    : data.groupId
    ? `/?group=${encodeURIComponent(data.groupId)}`
    : data.roomId
    ? `/?room=${encodeURIComponent(data.roomId)}`
    : data.ludoMatchId
    ? `/?ludo=${encodeURIComponent(data.ludoMatchId)}`
    : data.storyId
    ? `/?story=${encodeURIComponent(data.storyId)}`
    : data.openForum
    ? '/?forum=1'
    : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'NOTIFICATION_CLICK', data });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
