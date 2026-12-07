"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.scheduledRetentionCleanup = exports.paymobWebhook = exports.awardLudoMatchCoins = exports.ownerModerationAction = exports.notifyFriendsOnStoryCreated = exports.notifyFriendsOnForumPostCreated = exports.evaluateUserBadges = exports.BADGE_MILESTONES = void 0;
const https_1 = require("firebase-functions/v2/https");
const firestore_1 = require("firebase-functions/v2/firestore");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const admin = __importStar(require("firebase-admin"));
const firestore_2 = require("firebase-admin/firestore");
const crypto = __importStar(require("crypto"));
if (!admin.apps.length) {
    admin.initializeApp();
}
const FIRESTORE_DATABASE_ID = process.env.FIRESTORE_DATABASE_ID ||
    "ai-studio-arabegyptchat-0f30a306-6748-4873-88b8-0dddc4cb5a41";
const PRIMARY_OWNER_EMAIL = "samielsayed555@gmail.com";
const db = (0, firestore_2.getFirestore)(admin.app(), FIRESTORE_DATABASE_ID);
const ROLE_DEFAULT_BADGES = {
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
function extractBearerToken(authHeader) {
    if (!authHeader || typeof authHeader !== "string")
        return "";
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    return match ? match[1].trim() : "";
}
// 1. Shared Badges Milestones Configuration
exports.BADGE_MILESTONES = {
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
exports.evaluateUserBadges = (0, firestore_1.onDocumentWritten)({
    document: "users/{userId}",
    database: FIRESTORE_DATABASE_ID,
}, async (event) => {
    const afterData = event.data?.after.data();
    if (!afterData)
        return;
    const userId = event.params.userId;
    const currentBadges = afterData.badges || [];
    const earnedBadges = new Set(currentBadges);
    const giftsSent = afterData.totalGiftsSent || 0;
    const coinsSpent = afterData.totalCoinsSpent || 0;
    const timeSpent = afterData.totalTimeMinutes || 0;
    const messagesCount = afterData.totalMessagesSent || 0;
    const voiceMinutes = afterData.totalVoiceMinutes || 0;
    if (giftsSent >= exports.BADGE_MILESTONES.TOP_GIFTER.minGiftsSent ||
        coinsSpent >= exports.BADGE_MILESTONES.TOP_GIFTER.minCoinsSpent) {
        earnedBadges.add(exports.BADGE_MILESTONES.TOP_GIFTER.name);
    }
    if (timeSpent >= exports.BADGE_MILESTONES.ACTIVE_MEMBER.minTimeMinutes ||
        messagesCount >= exports.BADGE_MILESTONES.ACTIVE_MEMBER.minMessagesSent) {
        earnedBadges.add(exports.BADGE_MILESTONES.ACTIVE_MEMBER.name);
    }
    if (voiceMinutes >= exports.BADGE_MILESTONES.DIAMOND_VOICE.minVoiceMinutes) {
        earnedBadges.add(exports.BADGE_MILESTONES.DIAMOND_VOICE.name);
    }
    const updatedBadgesList = Array.from(earnedBadges);
    if (updatedBadgesList.length !== currentBadges.length ||
        !updatedBadgesList.every((b) => currentBadges.includes(b))) {
        await db.collection("users").doc(userId).update({
            badges: updatedBadgesList,
            lastBadgeEvaluation: admin.firestore.FieldValue.serverTimestamp(),
        });
    }
});
/**
 * Cloud Function: Notify friends when a new Forum Post is created (deduplicated per postId)
 */
exports.notifyFriendsOnForumPostCreated = (0, firestore_1.onDocumentCreated)({
    document: "forum_posts/{postId}",
    database: FIRESTORE_DATABASE_ID,
}, async (event) => {
    const snap = event.data;
    if (!snap)
        return;
    const post = snap.data() || {};
    const postId = event.params.postId;
    const authorId = String(post.authorId || "").trim();
    if (!authorId || !postId)
        return;
    const authorName = String(post.authorName || "صديقك").trim() || "صديقك";
    const authorAvatar = String(post.authorAvatar || "");
    const rawText = String(post.text || "").trim();
    const preview = rawText ? rawText.slice(0, 80) : "نشر منشوراً جديداً في المنتدى";
    const friendsSnap = await db.collection("users").doc(authorId).collection("friends").get();
    if (friendsSnap.empty)
        return;
    const notifId = `forum_post_${postId}`;
    const createdAt = Date.now();
    const batch = db.batch();
    let count = 0;
    for (const friendDoc of friendsSnap.docs) {
        const friendData = friendDoc.data() || {};
        const friendId = String(friendData.friendId || friendDoc.id || "").trim();
        if (!friendId || friendId === authorId)
            continue;
        const notifRef = db.collection("users").doc(friendId).collection("notifications").doc(notifId);
        batch.set(notifRef, {
            id: notifId,
            type: "forum_post",
            title: `نشر ${authorName} منشوراً جديداً`,
            body: preview,
            fromUserId: authorId,
            fromUserName: authorName,
            fromUserAvatar: authorAvatar,
            postId,
            read: false,
            createdAt,
        }, { merge: true });
        count++;
        if (count >= 400)
            break;
    }
    if (count > 0) {
        await batch.commit();
    }
});
/**
 * Cloud Function: Notify friends when a new 24h Story is created (deduplicated per storyId)
 */
exports.notifyFriendsOnStoryCreated = (0, firestore_1.onDocumentCreated)({
    document: "stories/{storyId}",
    database: FIRESTORE_DATABASE_ID,
}, async (event) => {
    const snap = event.data;
    if (!snap)
        return;
    const story = snap.data() || {};
    const storyId = event.params.storyId;
    const authorId = String(story.userId || story.authorId || "").trim();
    if (!authorId || !storyId)
        return;
    const authorName = String(story.userName || story.authorName || "صديقك").trim() || "صديقك";
    const authorAvatar = String(story.userAvatar || story.authorAvatar || "");
    const caption = String(story.caption || "").trim();
    const preview = caption ? caption.slice(0, 80) : "أضاف قصة جديدة على الحائط";
    const friendsSnap = await db.collection("users").doc(authorId).collection("friends").get();
    if (friendsSnap.empty)
        return;
    const notifId = `story_${storyId}`;
    const createdAt = Date.now();
    const batch = db.batch();
    let count = 0;
    for (const friendDoc of friendsSnap.docs) {
        const friendData = friendDoc.data() || {};
        const friendId = String(friendData.friendId || friendDoc.id || "").trim();
        if (!friendId || friendId === authorId)
            continue;
        const notifRef = db.collection("users").doc(friendId).collection("notifications").doc(notifId);
        batch.set(notifRef, {
            id: notifId,
            type: "story",
            title: `أضاف ${authorName} قصة جديدة`,
            body: preview,
            fromUserId: authorId,
            fromUserName: authorName,
            fromUserAvatar: authorAvatar,
            storyId,
            read: false,
            createdAt,
        }, { merge: true });
        count++;
        if (count >= 400)
            break;
    }
    if (count > 0) {
        await batch.commit();
    }
});
/**
 * Cloud Function: Verified Owner Moderation & Audit Log
 * Verifies Firebase ID Token + verified Primary Owner email, applies moderation updates
 * on 'users/{targetUserId}', and writes an immutable entry to 'owner_audit_logs'.
 */
exports.ownerModerationAction = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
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
        const updates = {
            updatedAt: Date.now(),
            updatedAtServer: admin.firestore.FieldValue.serverTimestamp(),
        };
        const auditDetails = {
            targetName: String(prevData.name || payload.targetName || ""),
        };
        if (action === "set_role") {
            const nextRole = String(payload.role || "member");
            if (!VALID_ROLES.has(nextRole) || nextRole === "owner") {
                res.status(400).json({ success: false, error: "Invalid role assignment" });
                return;
            }
            const nextVipBadge = typeof payload.vipBadge === "string"
                ? payload.vipBadge
                : ROLE_DEFAULT_BADGES[nextRole] ?? "";
            updates.role = nextRole;
            updates.vipBadge = nextVipBadge;
            if (nextRole.startsWith("vip_") || nextRole === "admin") {
                const days = Number(payload.vipDays) || 30;
                updates.vipActiveUntil = Date.now() + days * 24 * 60 * 60 * 1000;
                updates.vipGrantedAt = Date.now();
            }
            else {
                updates.vipActiveUntil = null;
            }
            auditDetails.previousRole = prevData.role || "member";
            auditDetails.nextRole = nextRole;
            auditDetails.vipBadge = nextVipBadge;
        }
        else if (action === "set_ban") {
            const isBanned = Boolean(payload.isBanned);
            const durationMs = Number(payload.durationMs) || 0;
            const banReason = String(payload.reason || "مخالفة قوانين شات مصر").slice(0, 240);
            updates.isBanned = isBanned;
            if (!isBanned) {
                updates.bannedUntil = null;
                updates.banReason = "";
            }
            else if (durationMs > 0) {
                updates.bannedUntil = Date.now() + durationMs;
                updates.banReason = banReason;
            }
            else {
                updates.bannedUntil = null;
                updates.banReason = banReason;
            }
            auditDetails.isBanned = isBanned;
            auditDetails.durationMs = durationMs;
            auditDetails.reason = banReason;
        }
        else if (action === "set_mute") {
            const isMuted = Boolean(payload.isMuted);
            updates.isMuted = isMuted;
            auditDetails.isMuted = isMuted;
        }
        else if (action === "set_verified") {
            const verified = Boolean(payload.verified);
            updates.verified = verified;
            auditDetails.verified = verified;
        }
        else if (action === "adjust_coins") {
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
        }
        else {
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
    }
    catch (err) {
        console.error("ownerModerationAction error:", err);
        res.status(401).json({ success: false, error: "Invalid or expired Firebase ID token" });
    }
});
/**
 * Cloud Function: Server-only Ludo Match Coin Reward
 * Verifies the winner's Firebase ID Token, validates an online human multiplayer
 * finished match atomically inside Firestore runTransaction, and credits coins once.
 */
exports.awardLudoMatchCoins = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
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
                return { ok: false, status: 404, error: "Match not found" };
            }
            const matchData = matchSnap.data() || {};
            if (matchData.status !== "finished" || !matchData.winnerColor) {
                return { ok: false, status: 400, error: "Match is not finished" };
            }
            if (matchData.matchSource === "local") {
                return { ok: false, status: 403, error: "Local bot matches are not eligible for server coin rewards" };
            }
            if (matchData.coinsAwarded === true) {
                return {
                    ok: true,
                    alreadyAwarded: true,
                    awardedCoins: Number(matchData.coinsAwardedAmount) || 0,
                };
            }
            const seats = Array.isArray(matchData.seats)
                ? matchData.seats
                : [];
            const humanSeats = seats.filter((s) => s.playerType === "human" && s.userId);
            const distinctHumanIds = new Set(humanSeats.map((s) => s.userId));
            if (distinctHumanIds.size < 2) {
                return { ok: false, status: 403, error: "At least 2 real human players are required for coin rewards" };
            }
            const winningSeat = seats.find((s) => s.color === matchData.winnerColor);
            if (!winningSeat || winningSeat.playerType !== "human" || winningSeat.userId !== decoded.uid) {
                return { ok: false, status: 403, error: "Authenticated user is not the match winner" };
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
            tx.set(winnerUserRef, {
                coins: nextCoins,
                updatedAt: Date.now(),
            }, { merge: true });
            return { ok: true, alreadyAwarded: false, awardedCoins: prize, nextCoins };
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
    }
    catch (err) {
        console.error("awardLudoMatchCoins error:", err);
        res.status(500).json({ success: false, error: "Failed to verify Ludo match reward" });
    }
});
/**
 * Cloud Function: Paymob Egypt Webhook
 * Validates HMAC SHA512 signature from Paymob and credits coins or VIP tier.
 */
exports.paymobWebhook = (0, https_1.onRequest)(async (req, res) => {
    if (req.method !== "POST") {
        res.status(405).send("Method Not Allowed");
        return;
    }
    const hmacSecret = process.env.PAYMOB_HMAC_SECRET || "PAYMOB_HMAC_SECRET_SAMPLE";
    const body = req.body;
    const obj = body.obj || body;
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
            }
            else {
                concatenatedString += obj[key] ?? "";
            }
        }
        const calculatedHmac = crypto
            .createHmac("sha512", hmacSecret)
            .update(concatenatedString)
            .digest("hex");
        const providedHmac = req.query.hmac;
        if (providedHmac && calculatedHmac !== providedHmac) {
            console.warn("HMAC verification failed for Paymob transaction");
            res.status(400).send("Invalid HMAC Signature");
            return;
        }
        const isSuccess = obj.success === true || obj.success === "true";
        const orderData = obj.order || {};
        const userId = orderData.shipping_data?.extra_description || obj.merchant_order_id;
        const amountEgp = (obj.amount_cents || 0) / 100;
        if (isSuccess && userId) {
            const userRef = db.collection("users").doc(userId);
            if (amountEgp >= 350) {
                await userRef.update({
                    coins: admin.firestore.FieldValue.increment(10000),
                    earningsEgp: admin.firestore.FieldValue.increment(0),
                });
            }
            else if (amountEgp >= 200) {
                await userRef.update({
                    coins: admin.firestore.FieldValue.increment(5000),
                });
            }
            else if (amountEgp >= 50) {
                await userRef.update({
                    coins: admin.firestore.FieldValue.increment(1000),
                });
            }
            if (amountEgp === 300) {
                await userRef.update({
                    role: "vip_diamond",
                    vipBadge: "Super VIP سوبر ملكي",
                    vipActiveUntil: Date.now() + 30 * 24 * 60 * 60 * 1000,
                });
            }
            else if (amountEgp === 150) {
                await userRef.update({
                    role: "vip_silver",
                    vipBadge: "VIP فضي",
                    vipActiveUntil: Date.now() + 30 * 24 * 60 * 60 * 1000,
                });
            }
            await db.collection("transactions").add({
                userId,
                amountEgp,
                transactionId: obj.id,
                status: "success",
                paymentMethod: obj.source_data?.type || "paymob",
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
        res.status(200).json({ success: true, received: true });
    }
    catch (error) {
        console.error("Error processing Paymob webhook:", error);
        res.status(500).send("Internal Server Error");
    }
});
/**
 * Scheduled Retention Cleanup:
 * Automatically purges expired stories (24h), old forum posts (7d), old public room messages (7d),
 * old private DMs (30d), and old transaction logs (90d).
 */
exports.scheduledRetentionCleanup = (0, scheduler_1.onSchedule)({
    schedule: "every 24 hours",
    timeZone: "Africa/Cairo",
}, async () => {
    const now = Date.now();
    const cutoff24h = now - 24 * 60 * 60 * 1000;
    const cutoff7d = now - 7 * 24 * 60 * 60 * 1000;
    const cutoff30d = now - 30 * 24 * 60 * 60 * 1000;
    const cutoff90d = now - 90 * 24 * 60 * 60 * 1000;
    const deleteQueryBatch = async (q) => {
        try {
            const snap = await q.limit(200).get();
            if (snap.empty)
                return 0;
            const batch = db.batch();
            snap.docs.forEach((d) => batch.delete(d.ref));
            await batch.commit();
            return snap.size;
        }
        catch (err) {
            console.warn("Retention batch delete warning:", err);
            return 0;
        }
    };
    // 1. Expired 24h stories
    await deleteQueryBatch(db.collection("stories").where("expiresAt", "<", now));
    await deleteQueryBatch(db.collection("stories").where("createdAt", "<", cutoff24h));
    // 2. Old forum posts (> 7 days)
    await deleteQueryBatch(db.collection("forum_posts").where("createdAtMs", "<", cutoff7d));
    // 3. Old public room messages (> 7 days) across rooms
    try {
        const roomsSnap = await db.collection("rooms").limit(50).get();
        for (const roomDoc of roomsSnap.docs) {
            await deleteQueryBatch(db
                .collection("rooms")
                .doc(roomDoc.id)
                .collection("messages")
                .where("createdAtMs", "<", cutoff7d));
        }
    }
    catch (err) {
        console.warn("Rooms retention cleanup warning:", err);
    }
    // 4. Old private chat messages (> 30 days)
    try {
        const chatsSnap = await db.collection("privateChats").limit(100).get();
        for (const chatDoc of chatsSnap.docs) {
            await deleteQueryBatch(db
                .collection("privateChats")
                .doc(chatDoc.id)
                .collection("messages")
                .where("createdAtMs", "<", cutoff30d));
        }
    }
    catch (err) {
        console.warn("Private chats retention cleanup warning:", err);
    }
    // 5. Old transaction logs (> 90 days)
    await deleteQueryBatch(db.collection("transactions").where("createdAt", "<", cutoff90d));
});
//# sourceMappingURL=index.js.map