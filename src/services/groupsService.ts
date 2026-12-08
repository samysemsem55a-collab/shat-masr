import {
  ref,
  onValue,
  set,
  push,
  update,
  remove,
  onDisconnect,
  query as rtdbQuery,
  limitToLast,
  orderByChild,
  get,
  serverTimestamp as rtdbServerTimestamp,
} from 'firebase/database';
import { rtdb } from './firebase';
import { GroupMessage, User, WhatsAppGroup, WhatsAppGroupMember } from '../types/chat';
import { getServerNowMs } from '../utils/presenceStatus';

const LOCAL_GROUPS_CACHE_KEY = 'shat_masr_whatsapp_groups_cache_v1';

function readCachedGroups(): WhatsAppGroup[] {
  try {
    const raw = localStorage.getItem(LOCAL_GROUPS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCachedGroups(groups: WhatsAppGroup[]): void {
  try {
    localStorage.setItem(LOCAL_GROUPS_CACHE_KEY, JSON.stringify(groups.slice(0, 60)));
  } catch {}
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

  const now = getServerNowMs();
  const groupId = `grp_${now}_${Math.random().toString(36).slice(2, 8)}`;

  const membersMap: Record<string, WhatsAppGroupMember> = {
    [params.creator.id]: {
      id: params.creator.id,
      name: params.creator.name || params.creator.username || 'عضو شات مصر',
      avatar: params.creator.avatar || '',
      role: params.creator.role || 'member',
      joinedAt: now,
    },
  };

  params.initialMembers.forEach((u) => {
    if (!u?.id || membersMap[u.id]) return;
    membersMap[u.id] = {
      id: u.id,
      name: u.name || u.username || 'عضو شات مصر',
      avatar: u.avatar || '',
      role: u.role || 'member',
      joinedAt: now,
    };
  });

  const group: WhatsAppGroup = {
    id: groupId,
    name: cleanName,
    description: (params.description || '').trim().slice(0, 240),
    avatarUrl: params.avatarUrl || '',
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

  const cached = readCachedGroups().filter((g) => g.id !== groupId);
  writeCachedGroups([group, ...cached]);

  if (rtdb) {
    await set(ref(rtdb, `app_config/groups/${groupId}`), group);
    const sysRef = push(ref(rtdb, `messages/${groupId}`));
    const sysMsg: GroupMessage & { timestamp: number } = {
      id: sysRef.key || `gmsg_${now}`,
      groupId,
      senderId: 'system',
      senderName: 'شات مصر',
      type: 'system',
      content: `مرحباً بكم في مجموعة "${cleanName}" 🎉`,
      createdAt: now,
      timestamp: now,
    };
    await set(sysRef, sysMsg);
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

  const filterAndSort = (rawList: WhatsAppGroup[]) =>
    rawList
      .filter((g) => g && g.id && g.members && Boolean(g.members[userId]))
      .sort((a, b) => (b.lastTimestamp || b.createdAt || 0) - (a.lastTimestamp || a.createdAt || 0));

  const initialCached = filterAndSort(readCachedGroups());
  if (initialCached.length > 0) {
    onGroups(initialCached);
  }

  if (!rtdb) {
    onGroups(initialCached);
    return () => {};
  }

  const groupsRef = ref(rtdb, 'app_config/groups');
  const unsub = onValue(
    groupsRef,
    (snap) => {
      const val = snap.val();
      const list: WhatsAppGroup[] = [];
      if (val && typeof val === 'object') {
        Object.entries(val).forEach(([gid, item]: [string, any]) => {
          if (!item || typeof item !== 'object') return;
          list.push({
            id: String(item.id || gid),
            name: String(item.name || 'مجموعة شات مصر'),
            description: String(item.description || ''),
            avatarUrl: String(item.avatarUrl || ''),
            creatorId: String(item.creatorId || ''),
            creatorName: String(item.creatorName || ''),
            admins: item.admins && typeof item.admins === 'object' ? item.admins : {},
            members: item.members && typeof item.members === 'object' ? item.members : {},
            createdAt: Number(item.createdAt) || Date.now(),
            lastMessage: item.lastMessage ? String(item.lastMessage) : undefined,
            lastSenderName: item.lastSenderName ? String(item.lastSenderName) : undefined,
            lastTimestamp: Number(item.lastTimestamp || item.createdAt) || 0,
            lastReadBy: item.lastReadBy && typeof item.lastReadBy === 'object' ? item.lastReadBy : {},
          });
        });
      }
      const userGroups = filterAndSort(list);
      writeCachedGroups(userGroups);
      onGroups(userGroups);
    },
    () => {
      onGroups(initialCached);
    }
  );

  return () => {
    unsub();
  };
}

export function subscribeToGroupMessages(
  groupId: string,
  onMessages: (messages: GroupMessage[]) => void,
  messageLimit: number = 120
): () => void {
  if (!groupId || !rtdb) {
    onMessages([]);
    return () => {};
  }

  const msgQ = rtdbQuery(ref(rtdb, `messages/${groupId}`), orderByChild('createdAt'), limitToLast(messageLimit));
  const unsub = onValue(
    msgQ,
    (snap) => {
      const val = snap.val();
      const list: GroupMessage[] = [];
      if (val && typeof val === 'object') {
        Object.entries(val).forEach(([mid, raw]: [string, any]) => {
          if (!raw || typeof raw !== 'object') return;
          list.push({
            id: String(raw.id || mid),
            groupId,
            senderId: String(raw.senderId || ''),
            senderName: String(raw.senderName || 'عضو شات مصر'),
            senderAvatar: raw.senderAvatar || '',
            senderRole: raw.senderRole || 'member',
            senderVipBadge: raw.senderVipBadge || '',
            type: raw.type || 'text',
            content: String(raw.content || ''),
            mediaUrl: raw.mediaUrl || undefined,
            replyTo: raw.replyTo || undefined,
            reactions: raw.reactions || {},
            userReactions: raw.userReactions || {},
            hiddenFor: raw.hiddenFor || {},
            createdAt: Number(raw.createdAt) || Date.now(),
          });
        });
      }
      list.sort((a, b) => a.createdAt - b.createdAt);
      onMessages(list);
    },
    () => onMessages([])
  );

  return () => {
    unsub();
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
    senderAvatar: params.sender.avatar || '',
    senderRole: params.sender.role || 'member',
    senderVipBadge: params.sender.vipBadge || '',
    type,
    content: text || (type === 'image' ? '📷 صورة' : '✨ ملصق'),
    ...(params.mediaUrl ? { mediaUrl: params.mediaUrl } : {}),
    ...(params.replyTo ? { replyTo: params.replyTo } : {}),
    createdAt: now,
  };

  if (rtdb) {
    const newRef = ref(rtdb, `messages/${params.groupId}/${msgId}`);
    await set(newRef, { ...msg, timestamp: now });
    await update(ref(rtdb, `app_config/groups/${params.groupId}`), {
      lastMessage: type === 'image' ? '📷 صورة' : msg.content.slice(0, 140),
      lastSenderName: msg.senderName,
      lastTimestamp: now,
      [`lastReadBy/${params.sender.id}`]: now,
    }).catch(() => {});
  }

  return msg;
}

export async function markGroupAsRead(groupId: string, userId: string): Promise<void> {
  if (!rtdb || !groupId || !userId) return;
  const now = getServerNowMs();
  await set(ref(rtdb, `app_config/groups/${groupId}/lastReadBy/${userId}`), now).catch(() => {});
}

export async function addGroupMembers(groupId: string, users: User[], actorName?: string): Promise<void> {
  if (!rtdb || !groupId || users.length === 0) return;
  const now = getServerNowMs();
  const updates: Record<string, any> = {};
  const addedNames: string[] = [];
  users.forEach((u) => {
    if (!u?.id) return;
    addedNames.push(u.name || u.username || 'عضو');
    updates[`members/${u.id}`] = {
      id: u.id,
      name: u.name || u.username || 'عضو شات مصر',
      avatar: u.avatar || '',
      role: u.role || 'member',
      joinedAt: now,
    };
  });
  await update(ref(rtdb, `app_config/groups/${groupId}`), updates);
  if (addedNames.length > 0) {
    const msgId = `gsys_${now}_${Math.random().toString(36).slice(2, 6)}`;
    await set(ref(rtdb, `messages/${groupId}/${msgId}`), {
      id: msgId,
      groupId,
      senderId: 'system',
      senderName: 'النظام',
      type: 'system',
      content: `${actorName ? actorName + ' أضاف' : 'تمت إضافة'}: ${addedNames.join('، ')}`,
      createdAt: now,
      timestamp: now,
    }).catch(() => {});
  }
}

export async function removeGroupMember(groupId: string, memberId: string, memberName?: string): Promise<void> {
  if (!rtdb || !groupId || !memberId) return;
  await remove(ref(rtdb, `app_config/groups/${groupId}/members/${memberId}`));
  await remove(ref(rtdb, `app_config/groups/${groupId}/admins/${memberId}`)).catch(() => {});
  const now = getServerNowMs();
  const msgId = `gsys_${now}_${Math.random().toString(36).slice(2, 6)}`;
  await set(ref(rtdb, `messages/${groupId}/${msgId}`), {
    id: msgId,
    groupId,
    senderId: 'system',
    senderName: 'النظام',
    type: 'system',
    content: `غادر ${memberName || 'أحد الأعضاء'} المجموعة`,
    createdAt: now,
    timestamp: now,
  }).catch(() => {});
}

export async function updateWhatsAppGroupInfo(
  groupId: string,
  patch: { name?: string; description?: string; avatarUrl?: string }
): Promise<void> {
  if (!rtdb || !groupId) return;
  const cleanPatch: Record<string, any> = {};
  if (typeof patch.name === 'string' && patch.name.trim()) {
    cleanPatch.name = patch.name.trim().slice(0, 80);
  }
  if (typeof patch.description === 'string') {
    cleanPatch.description = patch.description.trim().slice(0, 240);
  }
  if (typeof patch.avatarUrl === 'string') {
    cleanPatch.avatarUrl = patch.avatarUrl.trim();
  }
  if (Object.keys(cleanPatch).length === 0) return;
  await update(ref(rtdb, `app_config/groups/${groupId}`), cleanPatch);
}

export async function setGroupTyping(
  groupId: string,
  user: User,
  isTyping: boolean
): Promise<void> {
  if (!rtdb || !groupId || !user?.id) return;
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
  if (!rtdb || !groupId || !messageId || !emoji || !userId) return;
  const msgRef = ref(rtdb, `messages/${groupId}/${messageId}`);
  const snap = await get(msgRef).catch(() => null);
  if (!snap || !snap.exists()) return;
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

  await update(msgRef, { reactions, userReactions, updatedAt: rtdbServerTimestamp() }).catch(() => {});
}
