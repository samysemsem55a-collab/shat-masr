import {
  ref,
  onValue,
  set,
  update,
  remove,
  onDisconnect,
  query as rtdbQuery,
  limitToLast,
  orderByChild,
  get,
  serverTimestamp as rtdbServerTimestamp,
} from 'firebase/database';
import {
  collection,
  doc,
  limit as fsLimit,
  onSnapshot,
  orderBy as fsOrderBy,
  query as fsQuery,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, rtdb } from './firebase';
import { realtimeSocket } from './realtimeSocket';
import { GroupMessage, User, WhatsAppGroup, WhatsAppGroupMember } from '../types/chat';
import { getServerNowMs } from '../utils/presenceStatus';

const LOCAL_GROUPS_CACHE_KEY = 'shat_masr_whatsapp_groups_cache_v1';
const LOCAL_GROUP_MSGS_CACHE_PREFIX = 'shat_masr_whatsapp_group_msgs_v1_';

function readCachedGroups(): WhatsAppGroup[] {
  try {
    const raw = localStorage.getItem(LOCAL_GROUPS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((g) => normalizeWhatsAppGroup(g)).filter(Boolean) as WhatsAppGroup[] : [];
  } catch {
    return [];
  }
}

function writeCachedGroups(groups: WhatsAppGroup[]): void {
  try {
    localStorage.setItem(LOCAL_GROUPS_CACHE_KEY, JSON.stringify(groups.slice(0, 60)));
  } catch {}
}

function readCachedGroupMessages(groupId: string): GroupMessage[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_GROUP_MSGS_CACHE_PREFIX}${groupId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((m) => normalizeGroupMessage(m, groupId)).filter(Boolean) as GroupMessage[]
      : [];
  } catch {
    return [];
  }
}

function writeCachedGroupMessages(groupId: string, msgs: GroupMessage[]): void {
  try {
    localStorage.setItem(`${LOCAL_GROUP_MSGS_CACHE_PREFIX}${groupId}`, JSON.stringify(msgs.slice(-150)));
  } catch {}
}

function sanitizeAvatarForGroup(rawUrl?: string): string {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  if (s.length <= 700000) return s;
  return '';
}

function normalizeWhatsAppGroup(raw: any, fallbackId?: string): WhatsAppGroup | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || fallbackId || '').trim();
  if (!id) return null;

  const members: Record<string, WhatsAppGroupMember> = {};
  const rawMembersSource =
    raw.members && typeof raw.members === 'object'
      ? raw.members
      : raw.memberDetails && typeof raw.memberDetails === 'object'
      ? raw.memberDetails
      : null;

  if (rawMembersSource) {
    Object.entries(rawMembersSource).forEach(([uid, m]: [string, any]) => {
      if (!m || typeof m !== 'object') return;
      const memberId = String(m.id || uid);
      if (!memberId) return;
      members[memberId] = {
        id: memberId,
        name: String(m.name || 'عضو شات مصر'),
        avatar: String(m.avatar || ''),
        role: m.role || 'member',
        joinedAt: Number(m.joinedAt) || Date.now(),
      };
    });
  }

  if (Array.isArray(raw.memberIds)) {
    raw.memberIds.forEach((uid: any) => {
      const memberId = String(uid || '').trim();
      if (!memberId || members[memberId]) return;
      members[memberId] = {
        id: memberId,
        name: 'عضو شات مصر',
        avatar: '',
        role: 'member',
        joinedAt: Number(raw.createdAt) || Date.now(),
      };
    });
  }

  const creatorId = String(raw.creatorId || raw.createdBy || '');
  const admins: Record<string, boolean> =
    raw.admins && typeof raw.admins === 'object' ? { ...raw.admins } : {};
  if (Array.isArray(raw.adminIds)) {
    raw.adminIds.forEach((uid: any) => {
      if (uid) admins[String(uid)] = true;
    });
  }
  if (creatorId) admins[creatorId] = true;

  const lastReadBy: Record<string, number> =
    raw.lastReadBy && typeof raw.lastReadBy === 'object' ? { ...raw.lastReadBy } : {};

  return {
    id,
    name: String(raw.name || 'مجموعة شات مصر'),
    description: String(raw.description || ''),
    avatarUrl: String(raw.avatarUrl || ''),
    creatorId,
    creatorName: String(raw.creatorName || ''),
    admins,
    members,
    createdAt: Number(raw.createdAt) || Date.now(),
    lastMessage: raw.lastMessage ? String(raw.lastMessage) : undefined,
    lastSenderName: raw.lastSenderName ? String(raw.lastSenderName) : undefined,
    lastTimestamp: Number(raw.lastTimestamp || raw.lastMessageAt || raw.createdAt) || 0,
    lastReadBy,
  };
}

function toServerGroupPayload(group: WhatsAppGroup) {
  const memberIds = Object.keys(group.members || {});
  const adminIds = Object.keys(group.admins || {}).filter((id) => group.admins[id]);
  return {
    ...group,
    createdBy: group.creatorId,
    memberIds,
    adminIds,
    memberDetails: group.members,
    lastMessageAt: group.lastTimestamp || group.createdAt,
  };
}

function normalizeGroupMessage(raw: any, groupId: string, fallbackId?: string): GroupMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || fallbackId || '').trim();
  if (!id) return null;

  const reactions: { [emoji: string]: number } = {};
  const userReactions: { [userId: string]: string } =
    raw.userReactions && typeof raw.userReactions === 'object' ? { ...raw.userReactions } : {};

  if (raw.reactions && typeof raw.reactions === 'object') {
    Object.entries(raw.reactions).forEach(([emoji, val]: [string, any]) => {
      if (Array.isArray(val)) {
        if (val.length > 0) {
          reactions[emoji] = val.length;
          val.forEach((uid) => {
            if (uid) userReactions[String(uid)] = emoji;
          });
        }
      } else if (typeof val === 'number' && val > 0) {
        reactions[emoji] = val;
      }
    });
  }

  return {
    id,
    groupId: String(raw.groupId || groupId),
    senderId: String(raw.senderId || ''),
    senderName: String(raw.senderName || 'عضو شات مصر'),
    senderAvatar: raw.senderAvatar || '',
    senderRole: raw.senderRole || 'member',
    senderVipBadge: raw.senderVipBadge || '',
    type: (raw.type as GroupMessage['type']) || 'text',
    content: String(raw.content || ''),
    mediaUrl: raw.mediaUrl || undefined,
    replyTo: raw.replyTo || undefined,
    reactions,
    userReactions,
    hiddenFor: raw.hiddenFor || {},
    createdAt: Number(raw.createdAt || raw.timestamp) || Date.now(),
  };
}

export async function createWhatsAppGroup(params: {
  name: string;
  description?: string;
  avatarUrl?: string;
  creator: User;
  initialMembers: User[];
}): Promise<WhatsAppGroup> {
  const cleanName = params.name.trim().slice(0, 80);
  if (!cleanName) throw new Error('GROUP_NAME_REQUIRED');
  if (!params.creator?.id) throw new Error('CREATOR_REQUIRED');

  const now = getServerNowMs();
  const groupId = `grp_${now}_${Math.random().toString(36).slice(2, 8)}`;

  const membersMap: Record<string, WhatsAppGroupMember> = {
    [params.creator.id]: {
      id: params.creator.id,
      name: params.creator.name || params.creator.username || 'عضو شات مصر',
      avatar: sanitizeAvatarForGroup(params.creator.avatar),
      role: params.creator.role || 'member',
      joinedAt: now,
    },
  };

  (params.initialMembers || []).forEach((u) => {
    if (!u?.id || membersMap[u.id]) return;
    membersMap[u.id] = {
      id: u.id,
      name: u.name || u.username || 'عضو شات مصر',
      avatar: sanitizeAvatarForGroup(u.avatar),
      role: u.role || 'member',
      joinedAt: now,
    };
  });

  const group: WhatsAppGroup = {
    id: groupId,
    name: cleanName,
    description: (params.description || '').trim().slice(0, 240),
    avatarUrl: sanitizeAvatarForGroup(params.avatarUrl),
    creatorId: params.creator.id,
    creatorName: params.creator.name || 'عضو شات مصر',
    admins: { [params.creator.id]: true },
    members: membersMap,
    createdAt: now,
    lastMessage: `أنشأ ${params.creator.name || 'المؤسس'} المجموعة`,
    lastSenderName: 'النظام',
    lastTimestamp: now,
    lastReadBy: { [params.creator.id]: now },
  };

  const sysMsgId = `gsys_${now}_${Math.random().toString(36).slice(2, 6)}`;
  const sysMsg: GroupMessage & { timestamp: number } = {
    id: sysMsgId,
    groupId,
    senderId: 'system',
    senderName: 'شات مصر',
    type: 'system',
    content: `مرحباً بكم في مجموعة "${cleanName}" 🎉`,
    createdAt: now,
    timestamp: now,
  };

  const cached = readCachedGroups().filter((g) => g.id !== groupId);
  writeCachedGroups([group, ...cached]);
  writeCachedGroupMessages(groupId, [sysMsg]);

  const serverPayload = toServerGroupPayload(group);
  let restSaved = false;
  let fsSaved = false;
  let rtdbSaved = false;

  // 1) Primary persistent real-time API + WebSocket broadcast (works for both Guests & Google users)
  try {
    const resp = await fetch('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ group: serverPayload, initialMessage: sysMsg }),
    });
    if (resp.ok) {
      restSaved = true;
    }
  } catch (err) {
    console.warn('[GroupsService] REST /api/groups save notice:', err);
  }

  // 2) Firestore cloud persistence (best-effort dual sync)
  if (db) {
    try {
      await setDoc(doc(db, 'whatsapp_groups', groupId), serverPayload, { merge: true });
      await setDoc(doc(db, 'whatsapp_groups', groupId, 'messages', sysMsgId), sysMsg, { merge: true });
      fsSaved = true;
    } catch (err) {
      console.warn('[GroupsService] Firestore whatsapp_groups save notice:', err);
    }
  }

  // 3) RTDB mirror ONLY when Firebase Auth UID is active, and use auth.uid as RTDB senderId so validation rules pass
  const authedUid = auth?.currentUser?.uid;
  if (rtdb && authedUid) {
    try {
      await set(ref(rtdb, `app_config/groups/${groupId}`), group);
      await set(ref(rtdb, `messages/${groupId}/${sysMsgId}`), {
        ...sysMsg,
        senderId: authedUid,
      });
      rtdbSaved = true;
    } catch (err) {
      console.warn('[GroupsService] RTDB group mirror notice:', err);
    }
  }

  if (!restSaved && !fsSaved && !rtdbSaved) {
    // Retry REST once before giving up
    const retryResp = await fetch('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ group: serverPayload, initialMessage: sysMsg }),
    });
    if (!retryResp.ok) {
      throw new Error('FAILED_TO_CREATE_GROUP');
    }
  }

  return group;
}

export function subscribeToUserGroups(
  userId: string,
  onGroups: (groups: WhatsAppGroup[]) => void
): () => void {
  if (!userId) {
    onGroups([]);
    return () => {};
  }

  const groupsById = new Map<string, WhatsAppGroup>();

  const filterAndEmit = () => {
    const list = Array.from(groupsById.values())
      .filter((g) => g && g.id && g.members && Boolean(g.members[userId]))
      .sort((a, b) => (b.lastTimestamp || b.createdAt || 0) - (a.lastTimestamp || a.createdAt || 0));
    writeCachedGroups(list);
    onGroups(list);
  };

  const mergeIncomingGroup = (g: WhatsAppGroup | null) => {
    if (!g) return;
    const prev = groupsById.get(g.id);
    if (!prev) {
      groupsById.set(g.id, g);
      return;
    }
    const prevTs = prev.lastTimestamp || prev.createdAt || 0;
    const nextTs = g.lastTimestamp || g.createdAt || 0;
    const mergedMembers =
      Object.keys(g.members || {}).length > 0 ? g.members : prev.members;
    const mergedRead = { ...(prev.lastReadBy || {}), ...(g.lastReadBy || {}) };
    groupsById.set(g.id, {
      ...(nextTs >= prevTs ? { ...prev, ...g } : { ...g, ...prev }),
      members: mergedMembers,
      lastReadBy: mergedRead,
    });
  };

  readCachedGroups().forEach((g) => mergeIncomingGroup(g));
  filterAndEmit();

  // Seed from Express backend
  const fetchFromRest = () => {
    fetch(`/api/groups/user/${encodeURIComponent(userId)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.ok || !Array.isArray(data.groups)) return;
        data.groups.forEach((raw: any) => mergeIncomingGroup(normalizeWhatsAppGroup(raw)));
        filterAndEmit();
      })
      .catch(() => {});
  };
  fetchFromRest();

  // WebSocket real-time group updates
  const unsubWsGroup = realtimeSocket.subscribeToWhatsAppGroups(({ group, removedMemberId }) => {
    if (!group) return;
    const normalized = normalizeWhatsAppGroup(group);
    if (!normalized) return;
    if (removedMemberId === userId || !normalized.members[userId]) {
      groupsById.delete(normalized.id);
    } else {
      mergeIncomingGroup(normalized);
    }
    filterAndEmit();
  });

  const unsubReconnect = realtimeSocket.subscribeToReconnectSuccess(() => {
    fetchFromRest();
  });

  // Firestore real-time listener
  let unsubFirestore: (() => void) | null = null;
  if (db) {
    try {
      const q = fsQuery(
        collection(db, 'whatsapp_groups'),
        where('memberIds', 'array-contains', userId)
      );
      unsubFirestore = onSnapshot(
        q,
        (snap) => {
          snap.forEach((docSnap) => {
            mergeIncomingGroup(normalizeWhatsAppGroup(docSnap.data(), docSnap.id));
          });
          filterAndEmit();
        },
        () => {}
      );
    } catch {}
  }

  // RTDB real-time listener (publicly readable under app_config/groups)
  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdb = onValue(
        ref(rtdb, 'app_config/groups'),
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([gid, item]: [string, any]) => {
              const normalized = normalizeWhatsAppGroup(item, gid);
              if (normalized && normalized.members[userId]) {
                mergeIncomingGroup(normalized);
              }
            });
            filterAndEmit();
          }
        },
        () => {}
      );
    } catch {}
  }

  return () => {
    unsubWsGroup();
    unsubReconnect();
    if (unsubFirestore) unsubFirestore();
    if (unsubRtdb) unsubRtdb();
  };
}

export function subscribeToGroupMessages(
  groupId: string,
  onMessages: (messages: GroupMessage[]) => void,
  messageLimit: number = 120
): () => void {
  if (!groupId) {
    onMessages([]);
    return () => {};
  }

  const msgsMap = new Map<string, GroupMessage>();

  const emitSorted = () => {
    const list = Array.from(msgsMap.values())
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(-messageLimit);
    writeCachedGroupMessages(groupId, list);
    onMessages(list);
  };

  readCachedGroupMessages(groupId).forEach((m) => msgsMap.set(m.id, m));
  emitSorted();

  const fetchRestMsgs = () => {
    fetch(`/api/groups/${encodeURIComponent(groupId)}/messages`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.ok || !Array.isArray(data.messages)) return;
        data.messages.forEach((raw: any) => {
          const norm = normalizeGroupMessage(raw, groupId);
          if (norm) msgsMap.set(norm.id, norm);
        });
        emitSorted();
      })
      .catch(() => {});
  };
  fetchRestMsgs();

  const unsubWsMsg = realtimeSocket.subscribeToWhatsAppGroupMessages(groupId, (rawMsg) => {
    const norm = normalizeGroupMessage(rawMsg, groupId);
    if (norm) {
      msgsMap.set(norm.id, norm);
      emitSorted();
    }
  });

  const unsubReconnect = realtimeSocket.subscribeToReconnectSuccess(() => {
    fetchRestMsgs();
  });

  let unsubFs: (() => void) | null = null;
  if (db) {
    try {
      const q = fsQuery(
        collection(db, 'whatsapp_groups', groupId, 'messages'),
        fsOrderBy('createdAt', 'desc'),
        fsLimit(messageLimit)
      );
      unsubFs = onSnapshot(
        q,
        (snap) => {
          snap.forEach((docSnap) => {
            const norm = normalizeGroupMessage(docSnap.data(), groupId, docSnap.id);
            if (norm) msgsMap.set(norm.id, norm);
          });
          emitSorted();
        },
        () => {}
      );
    } catch {}
  }

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      const msgQ = rtdbQuery(
        ref(rtdb, `messages/${groupId}`),
        orderByChild('createdAt'),
        limitToLast(messageLimit)
      );
      unsubRtdb = onValue(
        msgQ,
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([mid, raw]: [string, any]) => {
              const norm = normalizeGroupMessage(raw, groupId, mid);
              if (norm) msgsMap.set(norm.id, norm);
            });
            emitSorted();
          }
        },
        () => {}
      );
    } catch {}
  }

  return () => {
    unsubWsMsg();
    unsubReconnect();
    if (unsubFs) unsubFs();
    if (unsubRtdb) unsubRtdb();
  };
}

export async function sendGroupMessage(params: {
  groupId: string;
  sender: User;
  content: string;
  type?: 'text' | 'image' | 'sticker';
  mediaUrl?: string;
  replyTo?: GroupMessage['replyTo'];
}): Promise<GroupMessage> {
  if (!params.groupId) throw new Error('GROUP_ID_REQUIRED');
  const now = getServerNowMs();
  const type = params.type || 'text';
  const text = params.content.trim();
  if (!text && !params.mediaUrl) throw new Error('EMPTY_MESSAGE');

  const msgId = `gmsg_${now}_${Math.random().toString(36).slice(2, 7)}`;
  const msg: GroupMessage = {
    id: msgId,
    groupId: params.groupId,
    senderId: params.sender.id,
    senderName: params.sender.name || params.sender.username || 'عضو شات مصر',
    senderAvatar: sanitizeAvatarForGroup(params.sender.avatar),
    senderRole: params.sender.role || 'member',
    senderVipBadge: params.sender.vipBadge || '',
    type,
    content: text || (type === 'image' ? '📷 صورة' : '✨ ملصق'),
    ...(params.mediaUrl ? { mediaUrl: params.mediaUrl } : {}),
    ...(params.replyTo ? { replyTo: params.replyTo } : {}),
    createdAt: now,
  };

  const cachedMsgs = readCachedGroupMessages(params.groupId).filter((m) => m.id !== msgId);
  writeCachedGroupMessages(params.groupId, [...cachedMsgs, msg]);

  const lastMessagePreview = type === 'image' ? '📷 صورة' : msg.content.slice(0, 140);
  const serverMsg = { ...msg, timestamp: now };

  let restOk = false;
  let fsOk = false;
  let rtdbOk = false;

  try {
    const resp = await fetch(`/api/groups/${encodeURIComponent(params.groupId)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: serverMsg,
        groupUpdates: {
          lastMessage: lastMessagePreview,
          lastSenderName: msg.senderName,
          lastTimestamp: now,
          lastMessageAt: now,
        },
      }),
    });
    if (resp.ok) restOk = true;
  } catch {}

  if (db) {
    try {
      await setDoc(doc(db, 'whatsapp_groups', params.groupId, 'messages', msgId), serverMsg, {
        merge: true,
      });
      await setDoc(
        doc(db, 'whatsapp_groups', params.groupId),
        {
          lastMessage: lastMessagePreview,
          lastSenderName: msg.senderName,
          lastTimestamp: now,
          lastMessageAt: now,
          [`lastReadBy.${params.sender.id}`]: now,
        },
        { merge: true }
      );
      fsOk = true;
    } catch {}
  }

  const authedUid = auth?.currentUser?.uid;
  if (rtdb && authedUid) {
    try {
      const newRef = ref(rtdb, `messages/${params.groupId}/${msgId}`);
      await set(newRef, { ...serverMsg, senderId: authedUid });
      await update(ref(rtdb, `app_config/groups/${params.groupId}`), {
        lastMessage: lastMessagePreview,
        lastSenderName: msg.senderName,
        lastTimestamp: now,
        [`lastReadBy/${params.sender.id}`]: now,
      }).catch(() => {});
      rtdbOk = true;
    } catch {}
  }

  if (!restOk && !fsOk && !rtdbOk) {
    throw new Error('FAILED_TO_SEND_GROUP_MESSAGE');
  }

  return msg;
}

export async function markGroupAsRead(groupId: string, userId: string): Promise<void> {
  if (!groupId || !userId) return;
  const now = getServerNowMs();

  fetch(`/api/groups/${encodeURIComponent(groupId)}/read`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  }).catch(() => {});

  if (db) {
    updateDoc(doc(db, 'whatsapp_groups', groupId), {
      [`lastReadBy.${userId}`]: now,
    }).catch(() => {});
  }

  if (rtdb && auth?.currentUser?.uid) {
    set(ref(rtdb, `app_config/groups/${groupId}/lastReadBy/${userId}`), now).catch(() => {});
  }
}

export async function addGroupMembers(
  groupId: string,
  users: User[],
  actorName?: string
): Promise<void> {
  if (!groupId || users.length === 0) return;
  const now = getServerNowMs();
  const addedIds: string[] = [];
  const memberDetails: Record<string, WhatsAppGroupMember> = {};
  const addedNames: string[] = [];
  const rtdbUpdates: Record<string, any> = {};

  users.forEach((u) => {
    if (!u?.id) return;
    addedIds.push(u.id);
    addedNames.push(u.name || u.username || 'عضو');
    const detail: WhatsAppGroupMember = {
      id: u.id,
      name: u.name || u.username || 'عضو شات مصر',
      avatar: sanitizeAvatarForGroup(u.avatar),
      role: u.role || 'member',
      joinedAt: now,
    };
    memberDetails[u.id] = detail;
    rtdbUpdates[`members/${u.id}`] = detail;
  });

  if (addedIds.length === 0) return;

  const sysMsgId = `gsys_${now}_${Math.random().toString(36).slice(2, 6)}`;
  const systemMessage = {
    id: sysMsgId,
    groupId,
    senderId: 'system',
    senderName: 'النظام',
    type: 'system' as const,
    content: `${actorName ? actorName + ' أضاف' : 'تمت إضافة'}: ${addedNames.join('، ')}`,
    createdAt: now,
    timestamp: now,
  };

  await fetch(`/api/groups/${encodeURIComponent(groupId)}/members/add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memberIds: addedIds, memberDetails, systemMessage }),
  }).catch(() => {});

  if (db) {
    try {
      const fsUpdates: Record<string, any> = {
        lastMessage: systemMessage.content,
        lastSenderName: systemMessage.senderName,
        lastTimestamp: now,
      };
      Object.entries(memberDetails).forEach(([uid, detail]) => {
        fsUpdates[`members.${uid}`] = detail;
      });
      await setDoc(doc(db, 'whatsapp_groups', groupId), fsUpdates, { merge: true });
      await setDoc(doc(db, 'whatsapp_groups', groupId, 'messages', sysMsgId), systemMessage, {
        merge: true,
      });
    } catch {}
  }

  const authedUid = auth?.currentUser?.uid;
  if (rtdb && authedUid) {
    try {
      await update(ref(rtdb, `app_config/groups/${groupId}`), rtdbUpdates);
      await set(ref(rtdb, `messages/${groupId}/${sysMsgId}`), {
        ...systemMessage,
        senderId: authedUid,
      }).catch(() => {});
    } catch {}
  }
}

export async function removeGroupMember(
  groupId: string,
  memberId: string,
  memberName?: string
): Promise<void> {
  if (!groupId || !memberId) return;
  const now = getServerNowMs();
  const sysMsgId = `gsys_${now}_${Math.random().toString(36).slice(2, 6)}`;
  const systemMessage = {
    id: sysMsgId,
    groupId,
    senderId: 'system',
    senderName: 'النظام',
    type: 'system' as const,
    content: `غادر ${memberName || 'أحد الأعضاء'} المجموعة`,
    createdAt: now,
    timestamp: now,
  };

  await fetch(`/api/groups/${encodeURIComponent(groupId)}/members/remove`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetUserId: memberId, systemMessage }),
  }).catch(() => {});

  const cached = readCachedGroups();
  const nextCached = cached
    .map((g) => {
      if (g.id !== groupId) return g;
      const nextMembers = { ...(g.members || {}) };
      delete nextMembers[memberId];
      const nextAdmins = { ...(g.admins || {}) };
      delete nextAdmins[memberId];
      return { ...g, members: nextMembers, admins: nextAdmins };
    });
  writeCachedGroups(nextCached);

  if (db) {
    try {
      await setDoc(
        doc(db, 'whatsapp_groups', groupId, 'messages', sysMsgId),
        systemMessage,
        { merge: true }
      );
    } catch {}
  }

  const authedUid = auth?.currentUser?.uid;
  if (rtdb && authedUid) {
    try {
      await remove(ref(rtdb, `app_config/groups/${groupId}/members/${memberId}`));
      await remove(ref(rtdb, `app_config/groups/${groupId}/admins/${memberId}`)).catch(() => {});
      await set(ref(rtdb, `messages/${groupId}/${sysMsgId}`), {
        ...systemMessage,
        senderId: authedUid,
      }).catch(() => {});
    } catch {}
  }
}

export async function updateWhatsAppGroupInfo(
  groupId: string,
  patch: { name?: string; description?: string; avatarUrl?: string }
): Promise<void> {
  if (!groupId) return;
  const cleanPatch: Record<string, any> = {};
  if (typeof patch.name === 'string' && patch.name.trim()) {
    cleanPatch.name = patch.name.trim().slice(0, 80);
  }
  if (typeof patch.description === 'string') {
    cleanPatch.description = patch.description.trim().slice(0, 240);
  }
  if (typeof patch.avatarUrl === 'string') {
    cleanPatch.avatarUrl = sanitizeAvatarForGroup(patch.avatarUrl);
  }
  if (Object.keys(cleanPatch).length === 0) return;

  await fetch(`/api/groups/${encodeURIComponent(groupId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ updates: cleanPatch }),
  }).catch(() => {});

  if (db) {
    updateDoc(doc(db, 'whatsapp_groups', groupId), cleanPatch).catch(() => {});
  }

  if (rtdb && auth?.currentUser?.uid) {
    update(ref(rtdb, `app_config/groups/${groupId}`), cleanPatch).catch(() => {});
  }
}

export async function setGroupTyping(
  groupId: string,
  user: User,
  isTyping: boolean
): Promise<void> {
  if (!rtdb || !groupId || !user?.id || !auth?.currentUser?.uid) return;
  const typingRef = ref(rtdb, `typing/groups_${groupId}/${user.id}`);
  if (isTyping) {
    const now = getServerNowMs();
    await set(typingRef, {
      id: user.id,
      name: user.name || 'عضو',
      isTyping: true,
      updatedAt: now,
    }).catch(() => {});
    try {
      onDisconnect(typingRef).remove();
    } catch {}
  } else {
    await remove(typingRef).catch(() => {});
  }
}

export function subscribeToGroupTyping(
  groupId: string,
  currentUserId: string,
  onTypingUsers: (names: string[]) => void
): () => void {
  if (!rtdb || !groupId) {
    onTypingUsers([]);
    return () => {};
  }

  let latestVal: Record<string, any> | null = null;
  const emitFresh = () => {
    const now = getServerNowMs();
    const names: string[] = [];
    if (latestVal && typeof latestVal === 'object') {
      Object.entries(latestVal).forEach(([uid, item]: [string, any]) => {
        if (uid === currentUserId || !item?.isTyping) return;
        const ts = Number(item.updatedAt) || 0;
        if (now - ts < 6000 && item.name) {
          names.push(String(item.name));
        }
      });
    }
    onTypingUsers(names);
  };

  const unsub = onValue(
    ref(rtdb, `typing/groups_${groupId}`),
    (snap) => {
      latestVal = snap.val();
      emitFresh();
    },
    () => onTypingUsers([])
  );
  const timer = setInterval(emitFresh, 2000);

  return () => {
    unsub();
    clearInterval(timer);
  };
}

export async function toggleGroupMessageReaction(
  groupId: string,
  messageId: string,
  emoji: string,
  userId: string
): Promise<void> {
  if (!groupId || !messageId || !emoji || !userId) return;

  await fetch(
    `/api/groups/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}/reaction`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emoji, userId }),
    }
  ).catch(() => {});

  if (rtdb && auth?.currentUser?.uid) {
    const msgRef = ref(rtdb, `messages/${groupId}/${messageId}`);
    const snap = await get(msgRef).catch(() => null);
    if (snap && snap.exists()) {
      const data = snap.val() || {};
      const reactions: Record<string, number> = { ...(data.reactions || {}) };
      const userReactions: Record<string, string> = { ...(data.userReactions || {}) };
      const prev = userReactions[userId];

      if (prev === emoji) {
        reactions[emoji] = Math.max(0, (reactions[emoji] || 1) - 1);
        if (reactions[emoji] === 0) delete reactions[emoji];
        delete userReactions[userId];
      } else {
        if (prev && reactions[prev]) {
          reactions[prev] = Math.max(0, reactions[prev] - 1);
          if (reactions[prev] === 0) delete reactions[prev];
        }
        reactions[emoji] = (reactions[emoji] || 0) + 1;
        userReactions[userId] = emoji;
      }

      await update(msgRef, { reactions, userReactions, updatedAt: rtdbServerTimestamp() }).catch(
        () => {}
      );
    }
  }
}
