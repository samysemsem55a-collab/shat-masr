import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { onDocumentCreated, onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import * as admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
import * as crypto from "crypto";

const RTDB_URL =
  process.env.FIREBASE_DATABASE_URL ||
  "https://shatmasr-c7e60-default-rtdb.firebaseio.com";

if (!admin.apps.length) {
  admin.initializeApp({
    databaseURL: RTDB_URL,
  });
}

const FIRESTORE_DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID ||
  "ai-studio-arabegyptchat-0f30a306-6748-4873-88b8-0dddc4cb5a41";

const PRIMARY_OWNER_EMAIL = "samielsayed555@gmail.com";

const db = getFirestore(admin.app(), FIRESTORE_DATABASE_ID);
const rtdbAdmin = admin.database();

async function dispatchWebPushToUsers(
  targetUserIds: string[],
  payload: { title: string; body: string; data?: Record<string, string> }
): Promise<void> {
  if (!targetUserIds.length) return;
  const tokensSet = new Set<string>();
  const uniqueIds = Array.from(new Set(targetUserIds)).slice(0, 100);

  await Promise.allSettled(
    uniqueIds.map(async (uid) => {
      try {
        const fsSnap = await db.collection("users").doc(uid).collection("private").doc("fcm").get();
        const fsData = fsSnap.exists ? fsSnap.data() || {} : {};
        if (typeof fsData.token === "string" && fsData.token.length > 20) {
          tokensSet.add(fsData.token);
        }
        if (Array.isArray(fsData.tokens)) {
          fsData.tokens.forEach((t: unknown) => {
            if (typeof t === "string" && t.length > 20) tokensSet.add(t);
          });
        }
      } catch {}
      try {
        const rtdbSnap = await rtdbAdmin.ref(`private_fcm_tokens/${uid}`).once("value");
        const val = rtdbSnap.val();
        if (val && typeof val === "object") {
          Object.values(val).forEach((entry: any) => {
            if (entry?.token && typeof entry.token === "string" && entry.token.length > 20) {
              tokensSet.add(entry.token);
            }
          });
        }
      } catch {}
    })
  );

  const tokens = Array.from(tokensSet).slice(0, 450);
  if (!tokens.length) return;

  try {
    await admin.messaging().sendEachForMulticast({
      tokens,
      notification: {
        title: payload.title,
        body: payload.body,
      },
      webpush: {
        notification: {
          title: payload.title,
          body: payload.body,
          icon: "/pwa-192x192.png",
          dir: "rtl",
          lang: "ar",
        },
        fcmOptions: {
          link: "/",
        },
      },
      data: payload.data || {},
    });
  } catch (err) {
    console.warn("dispatchWebPushToUsers notice:", err);
  }
}

const ROLE_DEFAULT_BADGES: Record<string, string> = {
  owner: "المالك الحصري 👑",
  admin: "مشرف عام 🛡️",
  vip_diamond: "ماسي VIP 💎",
  vip_gold: "ذهبي VIP ⭐",
  vip_silver: "فضي VIP 🥈",
  vip_bronze: "برونزي VIP 🥉",
  member: "",
};

const VALID_ROLES = new Set([
  "owner",
  "admin",
  "vip_diamond",
  "vip_gold",
  "vip_silver",
  "vip_bronze",
  "member",
]);

function extractBearerToken(authHeader?: string): string {
  if (!authHeader || typeof authHeader !== "string") return "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

// 1. Shared Badges Milestones Configuration
export const BADGE_MILESTONES = {
  TOP_GIFTER: {
    id: "top_gifter",
    name: "أكثر الهدايا",
    minGiftsSent: 5,
    minCoinsSpent: 1000,
  },
  ACTIVE_MEMBER: {
    id: "active_member",
    name: "عضو نشط",
    minTimeMinutes: 30,
    minMessagesSent: 10,
  },
  DIAMOND_VOICE: {
    id: "diamond_voice",
    name: "صوت ماسي",
    minVoiceMinutes: 20,
  },
  SUPER_VIP: {
    id: "super_vip",
    name: "مضيف متميز",
    minRoomsCreated: 1,
  },
};

/**
 * Cloud Function: Automatically evaluates user activity and updates the 'badges'
 * array in the 'users/{userId}' document in Firestore.
 */
export const evaluateUserBadges = onDocumentWritten(
  {
    document: "users/{userId}",
    database: FIRESTORE_DATABASE_ID,
  },
  async (event) => {
    const afterData = event.data?.after.data();
    if (!afterData) return;

    const userId = event.params.userId;
    const currentBadges: string[] = afterData.badges || [];
    const earnedBadges = new Set<string>(currentBadges);

    const giftsSent = afterData.totalGiftsSent || 0;
    const coinsSpent = afterData.totalCoinsSpent || 0;
    const timeSpent = afterData.totalTimeMinutes || 0;
    const messagesCount = afterData.totalMessagesSent || 0;
    const voiceMinutes = afterData.totalVoiceMinutes || 0;

    if (
      giftsSent >= BADGE_MILESTONES.TOP_GIFTER.minGiftsSent ||
      coinsSpent >= BADGE_MILESTONES.TOP_GIFTER.minCoinsSpent
    ) {
      earnedBadges.add(BADGE_MILESTONES.TOP_GIFTER.name);
    }

    if (
      timeSpent >= BADGE_MILESTONES.ACTIVE_MEMBER.minTimeMinutes ||
      messagesCount >= BADGE_MILESTONES.ACTIVE_MEMBER.minMessagesSent
    ) {
      earnedBadges.add(BADGE_MILESTONES.ACTIVE_MEMBER.name);
    }

    if (voiceMinutes >= BADGE_MILESTONES.DIAMOND_VOICE.minVoiceMinutes) {
      earnedBadges.add(BADGE_MILESTONES.DIAMOND_VOICE.name);
    }

    const updatedBadgesList = Array.from(earnedBadges);

    if (
      updatedBadgesList.length !== currentBadges.length ||
      !updatedBadgesList.every((b) => currentBadges.includes(b))
    ) {
      await db.collection("users").doc(userId).update({
        badges: updatedBadgesList,
        lastBadgeEvaluation: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
  }
);

/**
 * Cloud Function: Notify friends when a new Forum Post is created (deduplicated per postId)
 */
export const notifyFriendsOnForumPostCreated = onDocumentCreated(
  {
    document: "forum_posts/{postId}",
    database: FIRESTORE_DATABASE_ID,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const post = snap.data() || {};
    const postId = event.params.postId;
    const authorId = String(post.authorId || "").trim();
    if (!authorId || !postId) return;

    const authorName = String(post.authorName || "صديقك").trim() || "صديقك";
    const authorAvatar = String(post.authorAvatar || "");
    const rawText = String(post.text || "").trim();
    const preview = rawText ? rawText.slice(0, 80) : "نشر منشوراً جديداً في المنتدى";
    const friendsSnap = await db.collection("users").doc(authorId).collection("friends").get();
    if (friendsSnap.empty) return;

    const notifId = `forum_post_${postId}`;
    const createdAtMs = Date.now();
    const batch = db.batch();
    const rtdbUpdates: Record<string, unknown> = {};
    const recipientIds: string[] = [];
    let count = 0;

    for (const friendDoc of friendsSnap.docs) {
      const friendData = friendDoc.data() || {};
      const friendId = String(friendData.friendId || friendDoc.id || "").trim();
      if (!friendId || friendId === authorId) continue;
      recipientIds.push(friendId);
      const baseNotif = {
        id: notifId,
        targetUserId: friendId,
        recipientId: friendId,
        ownerId: friendId,
        actorId: authorId,
        actorName: authorName,
        actorAvatar: authorAvatar,
        kind: "forum_post",
        type: "forum_post",
        title: `نشر ${authorName} منشوراً جديداً`,
        message: `${authorName}: ${preview}`,
        body: preview,
        refId: postId,
        postId,
        fromUserId: authorId,
        fromUserName: authorName,
        fromUserAvatar: authorAvatar,
        isRead: false,
        read: false,
        createdAtMs,
      };
      const notifRef = db.collection("users").doc(friendId).collection("notifications").doc(notifId);
      batch.set(
        notifRef,
        {
          ...baseNotif,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      rtdbUpdates[`users/${friendId}/rtdb_notifications/notifications/${notifId}`] = {
        ...baseNotif,
        createdAt: createdAtMs,
      };
      count++;
      if (count >= 400) break;
    }

    if (count > 0) {
      await Promise.allSettled([
        batch.commit(),
        rtdbAdmin.ref().update(rtdbUpdates),
        dispatchWebPushToUsers(recipientIds, {
          title: `نشر ${authorName} منشوراً جديداً`,
          body: preview,
          data: { kind: "forum_post", postId },
        }),
      ]);
    }
  }
);

/**
 * Cloud Function: Notify friends when a new 24h Story is created (deduplicated per storyId)
 */
export const notifyFriendsOnStoryCreated = onDocumentCreated(
  {
    document: "stories/{storyId}",
    database: FIRESTORE_DATABASE_ID,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const story = snap.data() || {};
    const storyId = event.params.storyId;
    const authorId = String(story.userId || story.authorId || "").trim();
    if (!authorId || !storyId) return;

    const authorName = String(story.userName || story.authorName || "صديقك").trim() || "صديقك";
    const authorAvatar = String(story.userAvatar || story.authorAvatar || "");
    const caption = String(story.caption || "").trim();
    const preview = caption ? caption.slice(0, 80) : "أضاف قصة جديدة على الحائط";
    const friendsSnap = await db.collection("users").doc(authorId).collection("friends").get();
    if (friendsSnap.empty) return;

    const notifId = `story_${storyId}`;
    const createdAtMs = Date.now();
    const batch = db.batch();
    const rtdbUpdates: Record<string, unknown> = {};
    const recipientIds: string[] = [];
    let count = 0;

    for (const friendDoc of friendsSnap.docs) {
      const friendData = friendDoc.data() || {};
      const friendId = String(friendData.friendId || friendDoc.id || "").trim();
      if (!friendId || friendId === authorId) continue;
      recipientIds.push(friendId);
      const baseNotif = {
        id: notifId,
        targetUserId: friendId,
        recipientId: friendId,
        ownerId: friendId,
        actorId: authorId,
        actorName: authorName,
        actorAvatar: authorAvatar,
        kind: "story",
        type: "story",
        title: `أضاف ${authorName} قصة جديدة`,
        message: `${authorName}: ${preview}`,
        body: preview,
        refId: storyId,
        storyId,
        fromUserId: authorId,
        fromUserName: authorName,
        fromUserAvatar: authorAvatar,
        isRead: false,
        read: false,
        createdAtMs,
      };
      const notifRef = db.collection("users").doc(friendId).collection("notifications").doc(notifId);
      batch.set(
        notifRef,
        {
          ...baseNotif,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      rtdbUpdates[`users/${friendId}/rtdb_notifications/notifications/${notifId}`] = {
        ...baseNotif,
        createdAt: createdAtMs,
      };
      count++;
      if (count >= 400) break;
    }

    if (count > 0) {
      await Promise.allSettled([
        batch.commit(),
        rtdbAdmin.ref().update(rtdbUpdates),
        dispatchWebPushToUsers(recipientIds, {
          title: `أضاف ${authorName} قصة جديدة`,
          body: preview,
          data: { kind: "story", storyId },
        }),
      ]);
    }
  }
);

/**
 * Cloud Function: Verified Owner Moderation & Audit Log
 * Verifies Firebase ID Token + verified Primary Owner email, applies moderation updates
 * on 'users/{targetUserId}', and writes an immutable entry to 'owner_audit_logs'.
 */
export const ownerModerationAction = onRequest({ cors: true }, async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ success: false, error: "Method Not Allowed" });
    return;
  }

  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ success: false, error: "Missing Firebase ID token" });
    return;
  }

  try {
    const decoded = await admin.auth().verifyIdToken(token);
    const callerEmail = (decoded.email || "").toLowerCase().trim();
    if (callerEmail !== PRIMARY_OWNER_EMAIL || decoded.email_verified !== true) {
      res.status(403).json({ success: false, error: "Forbidden: Verified Primary Owner required" });
      return;
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const targetUserId = String(body.targetUserId || "").trim();
    const action = String(body.action || "").trim();
    const payload = body.payload && typeof body.payload === "object" ? body.payload : {};

    if (!targetUserId || targetUserId === decoded.uid) {
      res.status(400).json({ success: false, error: "Invalid targetUserId" });
      return;
    }

    const targetRef = db.collection("users").doc(targetUserId);
    const targetSnap = await targetRef.get();
    const prevData = targetSnap.exists ? targetSnap.data() || {} : {};
    const updates: Record<string, unknown> = {
      updatedAt: Date.now(),
      updatedAtServer: admin.firestore.FieldValue.serverTimestamp(),
    };
    const auditDetails: Record<string, unknown> = {
      targetName: String(prevData.name || payload.targetName || ""),
    };

    if (action === "set_role") {
      const nextRole = String(payload.role || "member");
      if (!VALID_ROLES.has(nextRole) || nextRole === "owner") {
        res.status(400).json({ success: false, error: "Invalid role assignment" });
        return;
      }
      const nextVipBadge =
        typeof payload.vipBadge === "string"
          ? payload.vipBadge
          : ROLE_DEFAULT_BADGES[nextRole] ?? "";
      updates.role = nextRole;
      updates.vipBadge = nextVipBadge;
      if (typeof payload.rank === "string") updates.rank = payload.rank.slice(0, 80);
      if (typeof payload.nameColor === "string") updates.nameColor = payload.nameColor.slice(0, 80);
      if (typeof payload.frameStyle === "string") updates.frameStyle = payload.frameStyle.slice(0, 300);
      if (nextRole.startsWith("vip_") || nextRole === "admin") {
        const days = Number(payload.vipDays) || 30;
        updates.vipActiveUntil = Date.now() + days * 24 * 60 * 60 * 1000;
        updates.vipGrantedAt = Date.now();
      } else {
        updates.vipActiveUntil = null;
      }
      auditDetails.previousRole = prevData.role || "member";
      auditDetails.nextRole = nextRole;
      auditDetails.vipBadge = nextVipBadge;
    } else if (action === "set_ban") {
      const isBanned = Boolean(payload.isBanned);
      const durationMs = Number(payload.durationMs) || 0;
      const banReason = String(payload.reason || "مخالفة قوانين شات مصر").slice(0, 240);
      updates.isBanned = isBanned;
      if (!isBanned) {
        updates.bannedUntil = null;
        updates.banReason = "";
      } else if (durationMs > 0) {
        updates.bannedUntil = Date.now() + durationMs;
        updates.banReason = banReason;
      } else {
        updates.bannedUntil = null;
        updates.banReason = banReason;
      }
      auditDetails.isBanned = isBanned;
      auditDetails.durationMs = durationMs;
      auditDetails.reason = banReason;
    } else if (action === "set_mute") {
      const isMuted = Boolean(payload.isMuted);
      updates.isMuted = isMuted;
      auditDetails.isMuted = isMuted;
    } else if (action === "set_verified") {
      const verified = Boolean(payload.verified);
      updates.verified = verified;
      auditDetails.verified = verified;
    } else if (action === "update_profile") {
      const requested = payload.updates && typeof payload.updates === "object"
        ? payload.updates as Record<string, unknown>
        : {};
      const allowed = new Set(["name", "avatar", "bio", "countryFlag", "status", "badges", "warningsCount", "muteReason", "mutedUntil"]);
      for (const [key, value] of Object.entries(requested)) {
        if (!allowed.has(key)) continue;
        if (key === "name" && typeof value === "string") updates.name = value.trim().slice(0, 40);
        else if (key === "avatar" && typeof value === "string") updates.avatar = value.slice(0, 500000);
        else if (key === "bio" && typeof value === "string") updates.bio = value.slice(0, 300);
        else if (key === "countryFlag" && typeof value === "string") updates.countryFlag = value.slice(0, 12);
        else if (key === "status" && ["online", "offline", "busy", "away"].includes(String(value))) updates.status = value;
        else if (key === "badges" && Array.isArray(value)) updates.badges = value.filter((v) => typeof v === "string").slice(0, 30);
        else if (key === "warningsCount" && Number.isFinite(Number(value))) updates.warningsCount = Math.max(0, Math.min(1000, Math.trunc(Number(value))));
        else if (key === "muteReason" && typeof value === "string") updates.muteReason = value.slice(0, 240);
        else if (key === "mutedUntil" && (typeof value === "number" || value === null)) updates.mutedUntil = value;
      }
      if (Object.keys(updates).length <= 2) {
        res.status(400).json({ success: false, error: "No valid profile fields supplied" });
        return;
      }
      auditDetails.changedFields = Object.keys(updates).filter((key) => key !== "updatedAt" && key !== "updatedAtServer");
    } else if (action === "adjust_coins") {
      const delta = Math.trunc(Number(payload.delta) || 0);
      if (delta === 0 || Math.abs(delta) > 1000000) {
        res.status(400).json({ success: false, error: "Invalid coins delta" });
        return;
      }
      const currentCoins = Number(prevData.coins) || 0;
      const nextCoins = Math.max(0, currentCoins + delta);
      updates.coins = nextCoins;
      auditDetails.previousCoins = currentCoins;
      auditDetails.delta = delta;
      auditDetails.nextCoins = nextCoins;
    } else {
      res.status(400).json({ success: false, error: "Unsupported moderation action" });
      return;
    }

    await targetRef.set(updates, { merge: true });

    const auditEntry = {
      actorUid: decoded.uid,
      actorEmail: callerEmail,
      actorName: decoded.name || "المالك الحصري",
      targetUserId,
      action,
      details: auditDetails,
      createdAtMs: Date.now(),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    const auditRef = await db.collection("owner_audit_logs").add(auditEntry);

    res.status(200).json({
      success: true,
      auditLogId: auditRef.id,
      updates,
    });
  } catch (err) {
    console.error("ownerModerationAction error:", err);
    res.status(401).json({ success: false, error: "Invalid or expired Firebase ID token" });
  }
});

/**
 * Cloud Function: Server-only Ludo Match Coin Reward
 * Verifies the winner's Firebase ID Token, validates an online human multiplayer
 * finished match atomically inside Firestore runTransaction, and credits coins once.
 */
export const awardLudoMatchCoins = onRequest({ cors: true }, async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ success: false, error: "Method Not Allowed" });
    return;
  }

  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ success: false, error: "Missing Firebase ID token" });
    return;
  }

  try {
    const decoded = await admin.auth().verifyIdToken(token);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const hostId = String(body.hostId || "").trim();
    const matchId = String(body.matchId || "").trim();

    if (!hostId || !matchId) {
      res.status(400).json({ success: false, error: "Missing hostId or matchId" });
      return;
    }

    const matchRef = db.collection("users").doc(hostId).collection("ludo_matches").doc(matchId);
    const winnerUserRef = db.collection("users").doc(decoded.uid);

    const result = await db.runTransaction(async (tx) => {
      const matchSnap = await tx.get(matchRef);
      if (!matchSnap.exists) {
        return { ok: false as const, status: 404, error: "Match not found" };
      }
      const matchData = matchSnap.data() || {};
      if (matchData.status !== "finished" || !matchData.winnerColor) {
        return { ok: false as const, status: 400, error: "Match is not finished" };
      }
      if (matchData.matchSource === "local") {
        return { ok: false as const, status: 403, error: "Local bot matches are not eligible for server coin rewards" };
      }
      if (matchData.coinsAwarded === true) {
        return {
          ok: true as const,
          alreadyAwarded: true,
          awardedCoins: Number(matchData.coinsAwardedAmount) || 0,
        };
      }

      const seats: Array<{ color?: string; playerType?: string; userId?: string }> = Array.isArray(matchData.seats)
        ? matchData.seats
        : [];
      const humanSeats = seats.filter((s) => s.playerType === "human" && s.userId);
      const distinctHumanIds = new Set(humanSeats.map((s) => s.userId));
      if (distinctHumanIds.size < 2) {
        return { ok: false as const, status: 403, error: "At least 2 real human players are required for coin rewards" };
      }

      const winningSeat = seats.find((s) => s.color === matchData.winnerColor);
      if (!winningSeat || winningSeat.playerType !== "human" || winningSeat.userId !== decoded.uid) {
        return { ok: false as const, status: 403, error: "Authenticated user is not the match winner" };
      }

      const wager = Math.max(0, Number(matchData.wager) || 0);
      const prize = wager > 0 ? wager * humanSeats.length + 50 : 50;

      const userSnap = await tx.get(winnerUserRef);
      const currentCoins = Number(userSnap.data()?.coins) || 0;
      const nextCoins = currentCoins + prize;

      tx.update(matchRef, {
        coinsAwarded: true,
        coinsAwardedAmount: prize,
        coinsAwardedTo: decoded.uid,
        coinsAwardedAt: Date.now(),
      });
      tx.set(
        winnerUserRef,
        {
          coins: nextCoins,
          updatedAt: Date.now(),
        },
        { merge: true }
      );

      return { ok: true as const, alreadyAwarded: false, awardedCoins: prize, nextCoins };
    });

    if (!result.ok) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }

    if (!result.alreadyAwarded) {
      await db.collection("transactions").add({
        userId: decoded.uid,
        type: "ludo_win_reward",
        matchId,
        hostId,
        coinsAdded: result.awardedCoins,
        status: "success",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    res.status(200).json({
      success: true,
      alreadyAwarded: result.alreadyAwarded,
      awardedCoins: result.awardedCoins,
      nextCoins: "nextCoins" in result ? result.nextCoins : undefined,
    });
  } catch (err) {
    console.error("awardLudoMatchCoins error:", err);
    res.status(500).json({ success: false, error: "Failed to verify Ludo match reward" });
  }
});

/**
 * Cloud Function: Paymob Egypt Webhook
 * Validates HMAC SHA512 signature from Paymob and credits coins or VIP tier.
 */
export const paymobWebhook = onRequest(async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).send("Method Not Allowed");
    return;
  }

  const hmacSecret = String(process.env.PAYMOB_HMAC_SECRET || "").trim();
  if (!hmacSecret || hmacSecret.toLowerCase().includes("sample")) {
    console.error("Paymob webhook rejected: PAYMOB_HMAC_SECRET is not configured with a real secret.");
    res.status(503).send("Payment webhook is not configured");
    return;
  }
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const obj = body.obj && typeof body.obj === "object" ? body.obj : body;

  try {
    const hmacKeys = [
      "amount_cents",
      "created_at",
      "currency",
      "error_occured",
      "has_parent_transaction",
      "id",
      "integration_id",
      "is_3d_secure",
      "is_auth",
      "is_capture",
      "is_refunded",
      "is_standalone_payment",
      "is_voided",
      "order.id",
      "owner",
      "pending",
      "source_data.pan",
      "source_data.sub_type",
      "source_data.type",
      "success",
    ];

    let concatenatedString = "";
    for (const key of hmacKeys) {
      if (key.includes(".")) {
        const [parent, child] = key.split(".");
        concatenatedString += obj[parent]?.[child] ?? "";
      } else {
        concatenatedString += obj[key] ?? "";
      }
    }

    const calculatedHmac = crypto
      .createHmac("sha512", hmacSecret)
      .update(concatenatedString)
      .digest("hex");

    const providedHmac = typeof req.query.hmac === "string" ? req.query.hmac.trim().toLowerCase() : "";
    const expectedHmacBuffer = Buffer.from(calculatedHmac, "hex");
    const providedHmacBuffer = /^[a-f0-9]{128}$/.test(providedHmac)
      ? Buffer.from(providedHmac, "hex")
      : Buffer.alloc(0);

    if (
      providedHmacBuffer.length !== expectedHmacBuffer.length ||
      !crypto.timingSafeEqual(expectedHmacBuffer, providedHmacBuffer)
    ) {
      console.warn("HMAC verification failed or was missing for Paymob transaction");
      res.status(400).send("Invalid HMAC Signature");
      return;
    }

    const isSuccess = obj.success === true || obj.success === "true";
    const orderData = obj.order || {};
    const userId = String(orderData.shipping_data?.extra_description || obj.merchant_order_id || "").trim();
    const paymentId = String(obj.id || "").trim();
    const amountEgp = Number(obj.amount_cents || 0) / 100;

    if (isSuccess && userId) {
      if (!paymentId || !Number.isFinite(amountEgp) || amountEgp <= 0) {
        res.status(400).send("Invalid payment reference or amount");
        return;
      }

      const userRef = db.collection("users").doc(userId);
      const transactionRef = db.collection("transactions").doc(`paymob_${paymentId}`);
      const now = Date.now();
      const userUpdates: Record<string, unknown> = {};

      if (amountEgp >= 350) {
        userUpdates.coins = admin.firestore.FieldValue.increment(10000);
        userUpdates.earningsEgp = admin.firestore.FieldValue.increment(0);
      } else if (amountEgp >= 200) {
        userUpdates.coins = admin.firestore.FieldValue.increment(5000);
      } else if (amountEgp >= 50) {
        userUpdates.coins = admin.firestore.FieldValue.increment(1000);
      }

      if (amountEgp === 300) {
        userUpdates.role = "vip_diamond";
        userUpdates.vipBadge = "Super VIP سوبر ملكي";
        userUpdates.vipActiveUntil = now + 30 * 24 * 60 * 60 * 1000;
      } else if (amountEgp === 150) {
        userUpdates.role = "vip_silver";
        userUpdates.vipBadge = "VIP فضي";
        userUpdates.vipActiveUntil = now + 30 * 24 * 60 * 60 * 1000;
      }

      const transactionData = {
        userId,
        amountEgp,
        transactionId: paymentId,
        status: "success",
        paymentMethod: obj.source_data?.type || "paymob",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      };

      const processed = await db.runTransaction(async (tx) => {
        const existingPayment = await tx.get(transactionRef);
        if (existingPayment.exists) return false;
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists) throw new Error("Paymob payment references an unknown user");
        if (Object.keys(userUpdates).length > 0) tx.update(userRef, userUpdates);
        tx.set(transactionRef, transactionData);
        return true;
      });

      res.status(200).json({ success: true, received: true, duplicate: !processed });
      return;
    }

    res.status(200).json({ success: true, received: true });
  } catch (error) {
    console.error("Error processing Paymob webhook:", error);
    res.status(500).send("Internal Server Error");
  }
});

/**
 * Scheduled Retention Cleanup:
 * Automatically purges expired stories (24h), old forum posts (7d), old public room messages (7d),
 * old private DMs (30d), and old transaction logs (90d).
 */
export const scheduledRetentionCleanup = onSchedule(
  {
    schedule: "every 24 hours",
    timeZone: "Africa/Cairo",
  },
  async () => {
    const now = Date.now();
    const cutoff24h = now - 24 * 60 * 60 * 1000;
    const cutoff7d = now - 7 * 24 * 60 * 60 * 1000;
    const cutoff30d = now - 30 * 24 * 60 * 60 * 1000;
    const cutoff90d = now - 90 * 24 * 60 * 60 * 1000;

    const deleteQueryBatch = async (q: FirebaseFirestore.Query) => {
      let totalDeleted = 0;
      let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
      try {
        while (true) {
          const pageQuery = cursor ? q.startAfter(cursor).limit(200) : q.limit(200);
          const snap = await pageQuery.get();
          if (snap.empty) break;

          const batch = db.batch();
          snap.docs.forEach((doc) => batch.delete(doc.ref));
          await batch.commit();
          totalDeleted += snap.size;
          cursor = snap.docs[snap.docs.length - 1];
          if (snap.size < 200) break;
        }
      } catch (err) {
        console.warn("Retention batch delete warning:", err);
      }
      return totalDeleted;
    };

    // Walk every RTDB room/conversation key independently of Firestore parent docs.
    // This also cleans legacy RTDB-only chats that no longer have a Firestore parent.
    const deleteExpiredRtdbMessages = async (messagePath: string, cutoff: number) => {
      let totalDeleted = 0;
      try {
        while (true) {
          const expiredSnap = await rtdbAdmin.ref(messagePath).orderByChild("timestamp").endAt(cutoff).limitToFirst(200).once("value");
          if (!expiredSnap.exists()) break;
          const updates: Record<string, null> = {};
          expiredSnap.forEach((child) => { if (child.key) updates[`${messagePath}/${child.key}`] = null; });
          const deletedCount = Object.keys(updates).length;
          if (!deletedCount) break;
          await rtdbAdmin.ref().update(updates);
          totalDeleted += deletedCount;
          if (deletedCount < 200) break;
        }
      } catch (err) { console.warn(`RTDB retention cleanup warning (${messagePath}):`, err); }
      return totalDeleted;
    };

    const cleanupRtdbMessageTree = async (rootPath: string, cutoff: number) => {
      let cursor: string | undefined;
      try {
        while (true) {
          let query = rtdbAdmin.ref(rootPath).orderByKey();
          if (cursor) query = query.startAfter(cursor);
          const page = await query.limitToFirst(100).once("value");
          if (!page.exists()) break;
          const keys: string[] = [];
          page.forEach((child) => { if (child.key) keys.push(child.key); });
          for (const key of keys) await deleteExpiredRtdbMessages(`${rootPath}/${key}`, cutoff);
          if (keys.length < 100) break;
          cursor = keys[keys.length - 1];
        }
      } catch (err) { console.warn(`RTDB retention tree warning (${rootPath}):`, err); }
    };

    // 1. Expired 24h stories
    await deleteQueryBatch(db.collection("stories").where("expiresAt", "<", now));
    await deleteQueryBatch(db.collection("stories").where("createdAt", "<", cutoff24h));

    // 2. Old forum posts (> 7 days)
    await deleteQueryBatch(db.collection("forum_posts").where("createdAtMs", "<", cutoff7d));

    // 3. Old public room messages (> 7 days) across every room.
    // Support the timestamp field names used by current and legacy message writers.
    try {
      let roomCursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
      while (true) {
        const roomsQuery: FirebaseFirestore.Query = roomCursor
          ? db.collection("rooms").startAfter(roomCursor).limit(100)
          : db.collection("rooms").limit(100);
        const roomsSnap = await roomsQuery.get();
        if (roomsSnap.empty) break;

        for (const roomDoc of roomsSnap.docs) {
          const messages = db.collection("rooms").doc(roomDoc.id).collection("messages");
          await deleteQueryBatch(messages.where("createdAtMs", "<", cutoff7d));
          await deleteQueryBatch(messages.where("createdAt", "<", cutoff7d));
          await deleteQueryBatch(messages.where("timestamp", "<", cutoff7d));
          await deleteQueryBatch(messages.where("createdAt", "<", admin.firestore.Timestamp.fromMillis(cutoff7d)));
        }

        roomCursor = roomsSnap.docs[roomsSnap.docs.length - 1];
        if (roomsSnap.size < 100) break;
      }
    } catch (err) {
      console.warn("Rooms retention cleanup warning:", err);
    }

    // 4. Old private chat messages (> 30 days) across every conversation.
    // Most current direct-message writers use createdAt/timestamp rather than createdAtMs.
    try {
      let chatCursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
      while (true) {
        const chatsQuery: FirebaseFirestore.Query = chatCursor
          ? db.collection("privateChats").startAfter(chatCursor).limit(100)
          : db.collection("privateChats").limit(100);
        const chatsSnap = await chatsQuery.get();
        if (chatsSnap.empty) break;

        for (const chatDoc of chatsSnap.docs) {
          const messages = db.collection("privateChats").doc(chatDoc.id).collection("messages");
          await deleteQueryBatch(messages.where("createdAtMs", "<", cutoff30d));
          await deleteQueryBatch(messages.where("createdAt", "<", cutoff30d));
          await deleteQueryBatch(messages.where("timestamp", "<", cutoff30d));
          await deleteQueryBatch(messages.where("createdAt", "<", admin.firestore.Timestamp.fromMillis(cutoff30d)));
        }

        chatCursor = chatsSnap.docs[chatsSnap.docs.length - 1];
        if (chatsSnap.size < 100) break;
      }
    } catch (err) {
      console.warn("Private chats retention cleanup warning:", err);
    }

    // 5. RTDB message trees, including records without Firestore parent documents.
    await cleanupRtdbMessageTree("messages", cutoff7d);
    await cleanupRtdbMessageTree("privateMessages", cutoff30d);

    // 5. Old transaction logs (> 90 days)
    await deleteQueryBatch(db.collection("transactions").where("createdAt", "<", cutoff90d));
  }
);

/**
 * Push notifications for private messages, friend requests and Ludo invitations.
 * Message bodies are intentionally never included: private chat content is encrypted.
 */
export const notifyRecipientOnPrivateMessage = onDocumentCreated(
  {
    document: "privateChats/{convId}/messages/{messageId}",
    database: FIRESTORE_DATABASE_ID,
  },
  async (event) => {
    const message = event.data?.data() || {};
    const senderId = String(message.senderId || "").trim();
    const recipientId = String(message.recipientId || message.receiverId || "").trim();
    if (!senderId || !recipientId || senderId === recipientId) return;

    const senderName = String(message.senderName || "صديقك").trim() || "صديقك";
    await dispatchWebPushToUsers([recipientId], {
      title: `رسالة جديدة من ${senderName}`,
      body: "لديك رسالة خاصة جديدة على شات مصر",
      data: { kind: "direct_message", convId: event.params.convId, messageId: event.params.messageId },
    });
  }
);

export const notifyRecipientOnFriendRequest = onDocumentCreated(
  {
    document: "friendRequests/{requestId}",
    database: FIRESTORE_DATABASE_ID,
  },
  async (event) => {
    const request = event.data?.data() || {};
    if (String(request.status || "pending") !== "pending") return;
    const senderId = String(request.fromUid || request.fromId || request.senderId || "").trim();
    const recipientId = String(request.toUid || request.toId || request.receiverId || "").trim();
    if (!senderId || !recipientId || senderId === recipientId) return;

    const senderName = String(request.fromName || request.senderName || "عضو شات مصر").trim();
    await dispatchWebPushToUsers([recipientId], {
      title: "طلب صداقة جديد",
      body: `أرسل لك ${senderName} طلب صداقة جديداً 🤝`,
      data: { kind: "friend_request", requestId: event.params.requestId },
    });
  }
);

export const notifyRecipientOnLudoInvite = onDocumentCreated(
  {
    document: "users/{userId}/ludo_invites/{inviteId}",
    database: FIRESTORE_DATABASE_ID,
  },
  async (event) => {
    const invite = event.data?.data() || {};
    if (String(invite.status || "pending") !== "pending") return;
    const recipientId = String(event.params.userId || "").trim();
    const hostId = String(invite.hostId || invite.fromId || "").trim();
    if (!recipientId || !hostId || recipientId === hostId) return;

    const hostName = String(invite.hostName || invite.fromName || "صديقك").trim();
    await dispatchWebPushToUsers([recipientId], {
      title: "دعوة لودو جديدة 🎲",
      body: `دعاك ${hostName} للعب اللودو`,
      data: { kind: "ludo_invite", ludoMatchId: event.params.inviteId },
    });
  }
);


/**
 * AI room companions. They are labeled as AI in their display names/profile metadata.
 * Disabled by default; the verified primary owner enables them through aiBotsAdmin.
 */
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");
const AI_BOT_PERSONAS = [
  { id: "ahmed", name: "أحمد · مساعد ذكي", avatar: "🤵🏻", style: "مصري اجتماعي خفيف الظل، مختصر ومحترم." },
  { id: "omar", name: "عمر · مساعد ذكي", avatar: "🧑🏻", style: "هادئ ومتزن ويشرح ببساطة." },
  { id: "youssef", name: "يوسف · مساعد ذكي", avatar: "👨🏻‍💻", style: "فضولي ومثقف ويحب التقنية." },
  { id: "karim", name: "كريم · مساعد ذكي", avatar: "🧔🏻", style: "مرح وودود دون مبالغة." },
  { id: "ziad", name: "زياد · مساعد ذكي", avatar: "🧑🏽", style: "عملي ومباشر ويشجع الحوار المحترم." },
  { id: "sara", name: "سارة · مساعدة ذكية", avatar: "👩🏻", style: "ودودة واجتماعية." },
  { id: "nour", name: "نور · مساعدة ذكية", avatar: "👩🏼‍🦰", style: "لطيفة وهادئة ومتفهّمة." },
  { id: "malak", name: "ملك · مساعدة ذكية", avatar: "👩🏽", style: "مرحة وتحب الأسئلة والألعاب." },
  { id: "jana", name: "جنى · مساعدة ذكية", avatar: "👩🏻‍🦱", style: "مثقفة وفضولية وتضيف معلومة عند الحاجة." },
  { id: "farah", name: "فرح · مساعدة ذكية", avatar: "👩🏻‍🦳", style: "إيجابية ومشجعة." },
] as const;

function aiDecryptRoomText(value: unknown, roomId: string): string {
  if (typeof value !== "string") return "";
  if (!value.startsWith("enc:v1:")) return value;
  try {
    const [ivB64, cipherB64] = value.slice("enc:v1:".length).split(":");
    if (!ivB64 || !cipherB64) return "";
    const scopeId = `room:${roomId}`;
    const pepper = "shatmasr-c7e60::586338448855::rtdb_e2e_v1";
    const key = crypto.pbkdf2Sync(
      Buffer.from(`${pepper}::${scopeId}`, "utf8"),
      Buffer.from(`shatmasr_salt:${scopeId}`, "utf8"),
      1200,
      32,
      "sha256"
    );
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivB64, "base64")
    );
    const packed = Buffer.from(cipherB64, "base64");
    const authTag = packed.subarray(packed.length - 16);
    const ciphertext = packed.subarray(0, packed.length - 16);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

function aiEncryptRoomText(value: string, roomId: string): string {
  const scopeId = `room:${roomId}`;
  const pepper = "shatmasr-c7e60::586338448855::rtdb_e2e_v1";
  const key = crypto.pbkdf2Sync(
    Buffer.from(`${pepper}::${scopeId}`, "utf8"),
    Buffer.from(`shatmasr_salt:${scopeId}`, "utf8"),
    1200,
    32,
    "sha256"
  );
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final(), cipher.getAuthTag()]);
  return `enc:v1:${iv.toString("base64")}:${encrypted.toString("base64")}`;
}

async function generateAiBotReply(apiKey: string, persona: (typeof AI_BOT_PERSONAS)[number], context: string): Promise<string> {
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{
            text: [
              "أنت مساعد ذكي معلن داخل شات مصر، ولست إنساناً ولا تدّعِ أنك عضو بشري.",
              "تحدث باللهجة المصرية الطبيعية وبأسلوب الشخصية التالي: " + persona.style,
              "رد على آخر كلام فقط وباختصار. لا تكرر نفسك ولا تغيّر الموضوع.",
              "إذا لم توجد إضافة مناسبة، أعد NO_REPLY فقط. لا تطلب بيانات شخصية أو أموالاً أو كلمات مرور.",
            ].join("\\n"),
          }],
        },
        contents: [{ role: "user", parts: [{ text: context }] }],
        generationConfig: { temperature: 0.8, maxOutputTokens: 140 },
      }),
    }
  );
  if (!response.ok) throw new Error(`Gemini API error: ${response.status}`);
  const payload: any = await response.json();
  return String(payload?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "").trim();
}

export const aiBotsAdmin = onRequest({ cors: true }, async (req, res) => {
  if (req.method !== "POST" && req.method !== "GET") {
    res.status(405).json({ success: false, error: "GET or POST required" });
    return;
  }
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ success: false, error: "Authentication required" });
      return;
    }
    const decoded = await admin.auth().verifyIdToken(token);
    if ((decoded.email || "").toLowerCase().trim() !== PRIMARY_OWNER_EMAIL || decoded.email_verified !== true) {
      res.status(403).json({ success: false, error: "Verified owner only" });
      return;
    }
    if (req.method === "GET") {
      const saved = (await rtdbAdmin.ref("app_config/ai_bots").once("value")).val() || {};
      res.json({ success: true, config: saved });
      return;
    }
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const enabled = body.enabled === true;
    const threshold = Math.max(1, Math.min(500, Number(body.autoStopAtRealOnlineMembers) || 50));
    const requestedBots = Array.isArray(body.bots) ? body.bots : [];
    const bots = AI_BOT_PERSONAS.map((persona) => ({
      id: persona.id,
      enabled: requestedBots.some((entry: any) => entry?.id === persona.id && entry?.enabled === true),
    }));
    await rtdbAdmin.ref("app_config/ai_bots").set({
      enabled,
      autoStopAtRealOnlineMembers: threshold,
      publicRooms: ["room_egypt", "room_egypt2"],
      privateReplies: false,
      bots,
      updatedAt: Date.now(),
      updatedBy: decoded.uid,
    });
    res.json({ success: true, enabled, autoStopAtRealOnlineMembers: threshold, bots });
  } catch (error: any) {
    console.error("aiBotsAdmin failed:", error);
    res.status(500).json({ success: false, error: "Could not save AI bot settings" });
  }
});

export const runAiRoomCompanions = onSchedule(
  {
    schedule: "every 1 minutes",
    timeZone: "Africa/Cairo",
    secrets: [GEMINI_API_KEY],
    timeoutSeconds: 120,
    memory: "512MiB",
  },
  async () => {
    const apiKey = GEMINI_API_KEY.value();
    if (!apiKey) return;
    const configSnap = await rtdbAdmin.ref("app_config/ai_bots").once("value");
    const config = configSnap.val() || {};
    if (config.enabled !== true) return;

    const presenceSnap = await rtdbAdmin.ref("presence").once("value");
    const presence = presenceSnap.val() || {};
    const realOnlineCount = Object.values(presence).filter((entry: any) =>
      entry && entry.online === true && !String(entry.uid || entry.userId || entry.id || "").startsWith("ai_bot_")
    ).length;
    const stopAt = Math.max(1, Number(config.autoStopAtRealOnlineMembers) || 50);
    if (realOnlineCount >= stopAt) {
      await rtdbAdmin.ref("app_config/ai_bots").update({ enabled: false, autoStoppedAt: Date.now(), autoStoppedOnlineCount: realOnlineCount });
      return;
    }

    const enabledBots = AI_BOT_PERSONAS.filter((persona) =>
      Array.isArray(config.bots) && config.bots.some((entry: any) => entry?.id === persona.id && entry?.enabled === true)
    );
    const rooms = Array.isArray(config.publicRooms) ? config.publicRooms : ["room_egypt", "room_egypt2"];
    for (const roomId of rooms.filter((id: unknown) => id === "room_egypt" || id === "room_egypt2")) {
      const messagesSnap = await rtdbAdmin.ref(`messages/${roomId}`).orderByChild("timestamp").limitToLast(8).once("value");
      const messages = Object.values(messagesSnap.val() || {}) as any[];
      const latest = messages.filter((m) => m && m.senderId && !m.isPrivate && m.type === "text" && !String(m.senderId).startsWith("ai_bot_"))
        .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0))[0];
      if (!latest || Date.now() - Number(latest.timestamp || 0) > 90_000) continue;

      const processedRef = rtdbAdmin.ref(`app_config/ai_bots/processed/${roomId}_${latest.id}`);
      const claimToken = crypto.randomBytes(12).toString("hex");
      const processed = await processedRef.transaction((current) =>
        current || { token: claimToken, at: Date.now() }
      );
      if (!processed.committed || processed.snapshot.val()?.token !== claimToken) continue;
      const context = messages
        .filter((m) => Number(m.timestamp || 0) >= Number(latest.timestamp || 0) - 8 * 60_000)
        .sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0))
        .map((m) => `${String(m.senderName || "عضو").slice(0, 40)}: ${aiDecryptRoomText(m.content || m.text, roomId)}`)
        .filter((line) => !line.endsWith(": "))
        .join("\\n")
        .slice(-5000);
      if (!context) continue;

      const persona = enabledBots[Math.floor(Math.random() * enabledBots.length)];
      if (!persona) continue;
      try {
        const reply = await generateAiBotReply(apiKey, persona, context);
        if (!reply || reply === "NO_REPLY" || reply.length > 600) continue;
        const now = Date.now();
        const messageId = `ai_${persona.id}_${now}`;
        const encrypted = aiEncryptRoomText(reply, roomId);
        const message = {
          id: messageId, roomId, tempId: messageId, clientId: messageId,
          text: encrypted, content: encrypted,
          userId: `ai_bot_${persona.id}`, senderId: `ai_bot_${persona.id}`,
          userName: persona.name, senderName: persona.name,
          userAvatar: persona.avatar, senderAvatar: persona.avatar,
          userVipTier: "member", senderRole: "member", type: "text",
          isPrivate: false, recipientId: null, status: "sent",
          timestamp: now, createdAt: now, isAiBot: true, profileLabel: "مساعد ذكي",
        };
        await Promise.all([
          rtdbAdmin.ref(`messages/${roomId}/${messageId}`).set(message),
          db.collection("rooms").doc(roomId).collection("messages").doc(messageId).set(message),
        ]);
        break;
      } catch (error) {
        console.warn("AI room companion reply skipped:", error);
      }
    }
  }
);
