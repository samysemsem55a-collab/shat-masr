import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { get, onDisconnect, onValue, ref, remove, runTransaction as rtdbRunTransaction, set, update } from 'firebase/database';
import {
  db,
  handleFirestoreError,
  isFirestoreQuotaExceeded,
  markUserNotificationsRead,
  OperationType,
  rtdb,
  sendUserRealtimeNotification,
} from '../../services/firebase';
import { realtimeSocket } from '../../services/realtimeSocket';
import { auth } from '../../services/firebase';

async function fetchWithLudoIdentity(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const user = auth.currentUser;
  if (!user) throw new Error('يجب تسجيل الدخول أولاً');
  const token = await user.getIdToken();
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  return fetchWithLudoIdentity(input, { ...init, headers });
}
import { User } from '../../types/chat';
import { getServerNowMs, resolveTimestampMs } from '../../utils/presenceStatus';
import { createInitialTokens, getSeatColorsForCount } from './constants';
import {
  LudoAcceptNotice,
  LudoColor,
  LudoInvite,
  LudoMatchmakingQueueEntry,
  LudoMatchState,
  LudoPlayerCount,
  LudoReaction,
  LudoSeat,
} from './types';

function normalizePlayerCount(val: unknown): LudoPlayerCount {
  if (val === 2 || val === 3 || val === 4) return val;
  return 2;
}

function sanitizeForRtdb<T>(value: T): T {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

function extractPlayersFromMatch(data: any): string[] {
  if (Array.isArray(data?.players) && data.players.length > 0) {
    return Array.from(new Set(data.players.map((p: any) => String(p || '').trim()).filter(Boolean)));
  }
  if (Array.isArray(data?.seats)) {
    return Array.from(
      new Set(
        data.seats
          .filter((s: any) => s && s.playerType === 'human' && s.userId)
          .map((s: any) => String(s.userId))
      )
    );
  }
  return data?.hostId ? [String(data.hostId)] : [];
}

function normalizeLudoMatchData(id: string, hostId: string, data: any): LudoMatchState {
  const resolvedHostId = String(data?.hostId || hostId || '');
  return {
    id,
    roomId: String(data?.roomId || id),
    hostId: resolvedHostId,
    hostName: String(data?.hostName || 'لاعب'),
    playerCount: normalizePlayerCount(data?.playerCount),
    wager: Number(data?.wager) || 0,
    status: (data?.status || 'waiting') as LudoMatchState['status'],
    type: (data?.type || (data?.matchSource === 'random_control' ? 'random' : 'invite')) as LudoMatchState['type'],
    players: extractPlayersFromMatch(data),
    playerNames: Array.isArray(data?.playerNames)
      ? data.playerNames.map((n: any) => String(n || '').trim()).filter(Boolean)
      : Array.isArray(data?.seats)
      ? data.seats.filter((s: any) => s && s.playerType === 'human' && s.name).map((s: any) => String(s.name))
      : data?.hostName
      ? [String(data.hostName)]
      : [],
    cancelledBy: data?.cancelledBy ? String(data.cancelledBy) : undefined,
    matchSource: data?.matchSource || undefined,
    seats: Array.isArray(data?.seats) ? data.seats : [],
    tokens:
      data?.tokens && typeof data.tokens === 'object'
        ? data.tokens
        : createInitialTokens(),
    turnIndex: Number(data?.turnIndex) || 0,
    diceValue: typeof data?.diceValue === 'number' ? data.diceValue : null,
    phase: data?.phase === 'move' ? 'move' : 'roll',
    consecutiveSixes: Number(data?.consecutiveSixes) || 0,
    golden7Used: Boolean(data?.golden7Used),
    lastActionText: data?.lastActionText || '',
    winnerColor: data?.winnerColor || null,
    winnerName: data?.winnerName || '',
    finishOrder: Array.isArray(data?.finishOrder) ? (data.finishOrder as LudoColor[]) : [],
    coinsAwarded: Boolean(data?.coinsAwarded),
    coinsAwardedAmount:
      typeof data?.coinsAwardedAmount === 'number' ? data.coinsAwardedAmount : undefined,
    latestReaction: data?.latestReaction || null,
    createdAt: resolveTimestampMs(data?.createdAt) ?? Date.now(),
    updatedAt: resolveTimestampMs(data?.updatedAt) ?? Date.now(),
  };
}

export async function createLudoMatch(match: LudoMatchState): Promise<void> {
  if (!match?.id || !match?.hostId) return;
  const now = getServerNowMs();
  const resolvedPlayers = extractPlayersFromMatch(match);
  const resolvedPlayerNames = Array.isArray(match.playerNames) && match.playerNames.length > 0
    ? match.playerNames
    : (match.seats || [])
        .filter((s) => s && s.playerType === 'human' && s.name)
        .map((s) => String(s.name));
  const resolvedType = match.type || (match.matchSource === 'random_control' ? 'random' : 'invite');
  const normalizedStatus: LudoMatchState['status'] =
    match.status === 'lobby' ? 'waiting' : match.status || 'waiting';

  const payload: LudoMatchState = {
    ...match,
    roomId: match.roomId || match.id,
    type: resolvedType,
    players: resolvedPlayers,
    playerNames: resolvedPlayerNames,
    status: normalizedStatus,
    createdAt: match.createdAt || now,
    updatedAt: now,
  };

  if (rtdb) {
    await set(ref(rtdb, `ludoRooms/${match.id}`), sanitizeForRtdb(payload)).catch(() => {});
  }

  const secondaryTasks: Promise<unknown>[] = [
    fetchWithLudoIdentity('/api/ludo/matches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match: payload }),
    }).catch(() => {}),
  ];
  if (rtdb) {
    secondaryTasks.push(
      set(ref(rtdb, `users/${match.hostId}/ludo_matches/${match.id}`), sanitizeForRtdb(payload)).catch(() => {})
    );
  }
  if (db && !isFirestoreQuotaExceeded) {
    secondaryTasks.push(
      setDoc(doc(db, 'users', match.hostId, 'ludo_matches', match.id), payload).catch((err) => {
        handleFirestoreError(err, OperationType.CREATE, `users/${match.hostId}/ludo_matches/${match.id}`);
      })
    );
  }
  await Promise.allSettled(secondaryTasks);
}

export async function updateLudoMatch(
  hostId: string,
  matchId: string,
  patch: Partial<LudoMatchState>
): Promise<void> {
  if (!matchId) return;
  const resolvedHostId = hostId || '';
  const payload: Partial<LudoMatchState> = {
    ...patch,
    updatedAt: getServerNowMs(),
  };
  const tasks: Promise<unknown>[] = [];

  if (rtdb) {
    tasks.push(
      update(ref(rtdb, `ludoRooms/${matchId}`), sanitizeForRtdb(payload)).catch(() => {})
    );
    if (resolvedHostId) {
      tasks.push(
        update(ref(rtdb, `users/${resolvedHostId}/ludo_matches/${matchId}`), sanitizeForRtdb(payload)).catch(() => {})
      );
    }
  }
  if (resolvedHostId) {
    tasks.push(
      fetchWithLudoIdentity(`/api/ludo/matches/${encodeURIComponent(resolvedHostId)}/${encodeURIComponent(matchId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patch: payload }),
      }).catch(() => {})
    );
    if (db && !isFirestoreQuotaExceeded) {
      tasks.push(
        setDoc(doc(db, 'users', resolvedHostId, 'ludo_matches', matchId), payload, { merge: true }).catch((err) => {
          handleFirestoreError(err, OperationType.UPDATE, `users/${resolvedHostId}/ludo_matches/${matchId}`);
        })
      );
    }
  }
  await Promise.allSettled(tasks);
}

export async function cancelLudoRoomBeforeStart(
  matchId: string,
  hostId: string,
  leavingUserId: string
): Promise<void> {
  if (!matchId || !leavingUserId) return;
  const now = getServerNowMs();
  const cancelPatch = {
    status: 'cancelled' as const,
    cancelledBy: leavingUserId,
    lastActionText: 'غادر أحد اللاعبين قبل بدء اللعب',
    updatedAt: now,
  };
  const tasks: Promise<unknown>[] = [];
  if (rtdb) {
    tasks.push(
      rtdbRunTransaction(ref(rtdb, `ludoRooms/${matchId}`), (current) => {
        if (!current || typeof current !== 'object') return current;
        if (current.status === 'finished' || current.status === 'cancelled') return current;
        return sanitizeForRtdb({
          ...current,
          ...cancelPatch,
        });
      }).catch(() => {})
    );
  }
  if (hostId) {
    tasks.push(
      updateLudoMatch(hostId, matchId, cancelPatch).catch(() => {})
    );
  }
  await Promise.allSettled(tasks);
}

export function subscribeToLudoMatch(
  hostId: string,
  matchId: string,
  onMatch: (match: LudoMatchState | null) => void
): () => void {
  if (!matchId) return () => {};
  let latestRoomRtdb: LudoMatchState | null | undefined = undefined;
  let latestLegacyRtdb: LudoMatchState | null | undefined = undefined;
  let latestFs: LudoMatchState | null | undefined = undefined;
  let latestServer: LudoMatchState | null | undefined = undefined;
  let lastEmittedSig = '';

  const emitBest = () => {
    const candidates = [latestRoomRtdb, latestServer, latestLegacyRtdb, latestFs].filter(
      (m): m is LudoMatchState => Boolean(m && typeof m === 'object')
    );
    let best: LudoMatchState | null = null;
    if (candidates.length > 0) {
      best = candidates.reduce((acc, cur) =>
        (cur.updatedAt || 0) >= (acc.updatedAt || 0) ? cur : acc
      );
    } else if (
      latestRoomRtdb === null &&
      (latestServer === null || latestServer === undefined) &&
      (latestFs === null || latestFs === undefined)
    ) {
      best = null;
    } else {
      return;
    }
    const sig = best
      ? `${best.id}:${best.updatedAt}:${best.status}:${best.turnIndex}:${best.phase}:${best.diceValue}`
      : 'null';
    if (sig === lastEmittedSig && best === null) return;
    lastEmittedSig = sig;
    onMatch(best);
  };

  let unsubRoomRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRoomRtdb = onValue(
        ref(rtdb, `ludoRooms/${matchId}`),
        (snap) => {
          const val = snap.val();
          latestRoomRtdb =
            val && typeof val === 'object'
              ? normalizeLudoMatchData(matchId, String(val.hostId || hostId || ''), val)
              : null;
          emitBest();
        },
        () => {}
      );
    } catch {}
  }

  const resolvedHost = hostId || '';
  const fetchServerMatch = () => {
    if (!resolvedHost) return;
    fetchWithLudoIdentity(`/api/ludo/matches/${encodeURIComponent(resolvedHost)}/${encodeURIComponent(matchId)}`, {
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok && data.match) {
          latestServer = normalizeLudoMatchData(matchId, resolvedHost, data.match);
          emitBest();
        } else if (data && data.match === null) {
          latestServer = null;
          emitBest();
        }
      })
      .catch(() => {});
  };
  fetchServerMatch();

  const unsubWsMatch = realtimeSocket.subscribeToLudoMatchUpdates(matchId, (rawMatch) => {
    if (rawMatch && typeof rawMatch === 'object') {
      latestServer = normalizeLudoMatchData(matchId, String(rawMatch.hostId || resolvedHost), rawMatch);
      emitBest();
    }
  });

  const unsubReconnect = realtimeSocket.subscribeToReconnectSuccess(() => {
    fetchServerMatch();
  });

  let unsubFs: (() => void) | null = null;
  if (db && resolvedHost && !isFirestoreQuotaExceeded) {
    try {
      unsubFs = onSnapshot(
        doc(db, 'users', resolvedHost, 'ludo_matches', matchId),
        (snap) => {
          try {
            latestFs = snap.exists() ? normalizeLudoMatchData(snap.id, resolvedHost, snap.data()) : null;
            emitBest();
          } catch (cbErr) {
            handleFirestoreError(cbErr, OperationType.GET, `users/${resolvedHost}/ludo_matches/${matchId}`);
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, `users/${resolvedHost}/ludo_matches/${matchId}`);
        }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${resolvedHost}/ludo_matches/${matchId}`);
    }
  }

  let unsubLegacyRtdb: (() => void) | null = null;
  if (rtdb && resolvedHost) {
    try {
      unsubLegacyRtdb = onValue(
        ref(rtdb, `users/${resolvedHost}/ludo_matches/${matchId}`),
        (snap) => {
          const val = snap.val();
          latestLegacyRtdb =
            val && typeof val === 'object' ? normalizeLudoMatchData(matchId, resolvedHost, val) : null;
          emitBest();
        },
        () => {}
      );
    } catch {}
  }

  return () => {
    unsubWsMatch();
    unsubReconnect();
    if (unsubRoomRtdb) unsubRoomRtdb();
    if (unsubFs) unsubFs();
    if (unsubLegacyRtdb) unsubLegacyRtdb();
  };
}

export function sendLudoLiveEvent(
  hostId: string,
  matchId: string,
  event: Record<string, any>,
  patch?: Partial<LudoMatchState>,
  targetUserIds?: string[]
): void {
  if (!matchId || !event) return;
  const ts = getServerNowMs();
  const eventId = event.eventId || `evt_${ts}_${Math.random().toString(36).slice(2, 7)}`;
  const enrichedEvent = { ...event, eventId, ts };

  try {
    realtimeSocket.sendLudoSync(hostId, matchId, enrichedEvent, patch, targetUserIds);
  } catch {}

  if (rtdb) {
    const syncPayload = sanitizeForRtdb({
      eventId,
      matchId,
      hostId,
      ts,
      event: enrichedEvent,
      patch: patch || null,
    });
    try {
      set(ref(rtdb, `ludoRooms/${matchId}/latest_event`), syncPayload).catch(() => {});
    } catch {}
    if (hostId) {
      try {
        set(ref(rtdb, `users/${hostId}/ludo_sync/${matchId}/latest_event`), syncPayload).catch(() => {});
      } catch {}
    }
  }
}

export function subscribeToLudoLiveEvents(
  hostId: string,
  matchId: string,
  onSync: (data: { matchId: string; hostId?: string; event: any; patch?: any }) => void
): () => void {
  if (!matchId) return () => {};
  const mountTs = getServerNowMs() - 2500;
  const seenEventIds = new Set<string>();

  const deliver = (data: { matchId: string; hostId?: string; event: any; patch?: any }) => {
    const evt = data?.event;
    if (!evt) return;
    const evtId = String(evt.eventId || '');
    const evtTs = Number(evt.ts || 0);
    if (evtTs > 0 && evtTs < mountTs) return;
    if (evtId) {
      if (seenEventIds.has(evtId)) return;
      seenEventIds.add(evtId);
      if (seenEventIds.size > 120) {
        const first = seenEventIds.values().next().value;
        if (first) seenEventIds.delete(first);
      }
    }
    onSync(data);
  };

  const unsubSocket = realtimeSocket.subscribeToLudoSync(matchId, deliver);
  let unsubRoomSync: (() => void) | null = null;
  let unsubLegacySync: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRoomSync = onValue(
        ref(rtdb, `ludoRooms/${matchId}/latest_event`),
        (snap) => {
          const val = snap.val();
          if (val && typeof val === 'object' && val.event) {
            deliver({
              matchId,
              hostId: val.hostId || hostId,
              event: val.event,
              patch: val.patch || undefined,
            });
          }
        },
        () => {}
      );
    } catch {}
    if (hostId) {
      try {
        unsubLegacySync = onValue(
          ref(rtdb, `users/${hostId}/ludo_sync/${matchId}/latest_event`),
          (snap) => {
            const val = snap.val();
            if (val && typeof val === 'object' && val.event) {
              deliver({
                matchId,
                hostId: val.hostId || hostId,
                event: val.event,
                patch: val.patch || undefined,
              });
            }
          },
          () => {}
        );
      } catch {}
    }
  }

  return () => {
    unsubSocket();
    if (unsubRoomSync) unsubRoomSync();
    if (unsubLegacySync) unsubLegacySync();
  };
}

export async function sendLudoInvite(params: {
  matchId: string;
  hostUser: User;
  targetUserId: string;
  targetUserName?: string;
  seatColor?: LudoColor;
  playerCount: LudoPlayerCount;
  wager: number;
}): Promise<void> {
  const { matchId, hostUser, targetUserId, targetUserName, seatColor, playerCount, wager } = params;
  if (!matchId || !hostUser?.id || !targetUserId) return;
  const now = getServerNowMs();
  const baseInvite = {
    id: matchId,
    roomId: matchId,
    matchId,
    fromId: hostUser.id,
    toId: targetUserId,
    fromUserId: hostUser.id,
    toUserId: targetUserId,
    fromName: hostUser.name || 'عضو شات مصر',
    toName: targetUserName || 'لاعب',
    hostId: hostUser.id,
    hostName: hostUser.name || 'عضو شات مصر',
    hostAvatar: hostUser.avatar || '',
    targetId: targetUserId,
    receiverId: targetUserId,
    seatColor: seatColor || 'yellow',
    playerCount,
    wager: Number(wager) || 0,
    status: 'pending' as const,
    createdAtMs: now,
    createdAt: now,
  };

  try {
    realtimeSocket.sendLudoInvite(targetUserId, baseInvite);
  } catch {}

  if (rtdb) {
    await set(ref(rtdb, `ludoInvites/${matchId}`), sanitizeForRtdb(baseInvite)).catch(() => {});
  }

  sendUserRealtimeNotification({
    targetUserId,
    actorId: hostUser.id,
    actorName: hostUser.name || 'عضو شات مصر',
    actorAvatar: hostUser.avatar || '',
    kind: 'ludo_invite',
    message:
      Number(wager) > 0
        ? `دعاك ${hostUser.name || 'عضو شات مصر'} للعب اللودو (${playerCount} لاعبين • رهان ${wager} 🪙)`
        : `دعاك ${hostUser.name || 'عضو شات مصر'} للعب طاولة لودو (${playerCount} لاعبين) 🎲`,
    refId: matchId,
    dedupeKey: `ludo_inv_${matchId}`,
  }).catch(() => {});

  if (db && !isFirestoreQuotaExceeded) {
    setDoc(doc(db, 'users', targetUserId, 'ludo_invites', matchId), {
      ...baseInvite,
      createdAt: serverTimestamp(),
    }).catch((err) => {
      handleFirestoreError(err, OperationType.CREATE, `users/${targetUserId}/ludo_invites/${matchId}`);
    });
  }
}

export async function getLudoInviteById(matchId: string): Promise<LudoInvite | null> {
  if (!matchId || !rtdb) return null;
  try {
    const snap = await get(ref(rtdb, `ludoInvites/${matchId}`));
    const raw = snap.val();
    if (!raw || typeof raw !== 'object') return null;
    const toId = String(raw.toId || raw.toUserId || raw.targetId || raw.receiverId || '');
    const fromId = String(raw.fromId || raw.fromUserId || raw.hostId || '');
    const fromName = String(raw.fromName || raw.hostName || 'عضو شات مصر');
    const resolvedMatchId = String(raw.roomId || raw.matchId || matchId);
    return {
      id: String(raw.id || resolvedMatchId),
      roomId: resolvedMatchId,
      matchId: resolvedMatchId,
      fromId,
      toId,
      fromUserId: fromId,
      toUserId: toId,
      fromName,
      toName: raw.toName ? String(raw.toName) : undefined,
      hostId: String(raw.hostId || fromId),
      hostName: fromName,
      hostAvatar: raw.hostAvatar || '',
      targetId: toId,
      seatColor: (raw.seatColor || 'yellow') as LudoColor,
      playerCount: normalizePlayerCount(raw.playerCount),
      wager: Number(raw.wager) || 0,
      status: (raw.status || 'pending') as LudoInvite['status'],
      createdAt: resolveTimestampMs(raw.createdAtMs ?? raw.createdAt) ?? getServerNowMs(),
    };
  } catch {
    return null;
  }
}

export function subscribeToIncomingLudoInvites(
  userId: string,
  onInvites: (invites: LudoInvite[]) => void
): () => void {
  if (!userId) return () => {};
  const fsMap = new Map<string, LudoInvite & { updatedAt?: number }>();
  const rtdbMap = new Map<string, LudoInvite & { updatedAt?: number }>();
  const closedIds = new Set<string>();

  const emitMerged = () => {
    const now = getServerNowMs();
    const merged = new Map<string, LudoInvite & { updatedAt?: number }>();
    [...fsMap.values(), ...rtdbMap.values()].forEach((inv) => {
      const target = inv.toId || inv.toUserId || inv.targetId || '';
      if (!inv?.matchId || target !== userId || closedIds.has(inv.matchId)) return;
      if (inv.status !== 'pending') {
        closedIds.add(inv.matchId);
        return;
      }
      const existing = merged.get(inv.matchId);
      if (!existing || (inv.updatedAt || inv.createdAt || 0) >= (existing.updatedAt || existing.createdAt || 0)) {
        merged.set(inv.matchId, inv);
      }
    });
    const list = Array.from(merged.values())
      .filter((inv) => inv.status === 'pending' && now - (inv.createdAt || now) < 600000)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    onInvites(list);
  };

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdb = onValue(
        ref(rtdb, 'ludoInvites'),
        (snap) => {
          const val = snap.val();
          const now = getServerNowMs();
          rtdbMap.clear();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([key, raw]: [string, any]) => {
              if (!raw || typeof raw !== 'object') return;
              const toId = String(raw.toId || raw.toUserId || raw.targetId || raw.receiverId || '');
              if (toId !== userId) return;
              const matchId = String(raw.roomId || raw.matchId || key);
              const status = (raw.status || 'pending') as LudoInvite['status'];
              if (status !== 'pending') {
                closedIds.add(matchId);
                fsMap.delete(matchId);
                return;
              }
              const fromId = String(raw.fromId || raw.fromUserId || raw.hostId || '');
              const fromName = String(raw.fromName || raw.hostName || 'عضو شات مصر');
              rtdbMap.set(matchId, {
                id: String(raw.id || key),
                roomId: matchId,
                matchId,
                fromId,
                toId,
                fromUserId: fromId,
                toUserId: toId,
                fromName,
                toName: raw.toName ? String(raw.toName) : undefined,
                hostId: String(raw.hostId || fromId),
                hostName: fromName,
                hostAvatar: raw.hostAvatar || '',
                targetId: toId,
                seatColor: (raw.seatColor || 'yellow') as LudoColor,
                playerCount: normalizePlayerCount(raw.playerCount),
                wager: Number(raw.wager) || 0,
                status,
                createdAt: resolveTimestampMs(raw.createdAtMs ?? raw.createdAt) ?? now,
                updatedAt: resolveTimestampMs(raw.updatedAt) ?? now,
              });
            });
          }
          emitMerged();
        },
        () => {}
      );
    } catch {}
  }

  let unsubFs: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const q = query(
        collection(db, 'users', userId, 'ludo_invites'),
        where('status', '==', 'pending')
      );
      unsubFs = onSnapshot(
        q,
        (snap) => {
          try {
            const now = getServerNowMs();
            fsMap.clear();
            snap.docs.forEach((d) => {
              const data = d.data() as any;
              const matchId = String(data.roomId || data.matchId || d.id);
              const toId = String(data.toId || data.targetId || data.receiverId || userId);
              fsMap.set(matchId, {
                id: data.id || d.id,
                roomId: matchId,
                matchId,
                fromId: String(data.fromId || data.hostId || ''),
                toId,
                hostId: String(data.hostId || data.fromId || ''),
                hostName: String(data.hostName || 'عضو شات مصر'),
                hostAvatar: data.hostAvatar || '',
                targetId: toId,
                seatColor: (data.seatColor || 'yellow') as LudoColor,
                playerCount: normalizePlayerCount(data.playerCount),
                wager: Number(data.wager) || 0,
                status: (data.status || 'pending') as LudoInvite['status'],
                createdAt: resolveTimestampMs(data.createdAt ?? data.createdAtMs) ?? now,
                updatedAt: resolveTimestampMs(data.updatedAt) ?? now,
              });
            });
            emitMerged();
          } catch (cbErr) {
            handleFirestoreError(cbErr, OperationType.LIST, `users/${userId}/ludo_invites`);
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `users/${userId}/ludo_invites`);
        }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `users/${userId}/ludo_invites`);
    }
  }

  return () => {
    if (unsubRtdb) unsubRtdb();
    if (unsubFs) unsubFs();
  };
}

function computeAcceptedMatchPatch(
  data: any,
  acceptorUser: User,
  now: number
): Partial<LudoMatchState> | null {
  if (!data || typeof data !== 'object') return null;
  const seats = Array.isArray(data.seats) ? [...data.seats] : [];
  let updated = false;
  const nextSeats = seats.map((s) => {
    if (s && s.userId === acceptorUser.id) {
      updated = true;
      return {
        ...s,
        playerType: 'human' as const,
        name: acceptorUser.name || s.name || 'لاعب',
        avatar: acceptorUser.avatar || s.avatar || '',
        role: acceptorUser.role,
        vipBadge: acceptorUser.vipBadge,
        country: acceptorUser.country,
        countryFlag: acceptorUser.countryFlag,
        joined: true,
      };
    }
    return s;
  });
  if (!updated) {
    const openIdx = nextSeats.findIndex(
      (s) => s && (!s.joined || s.playerType === 'empty' || s.playerType === 'bot')
    );
    if (openIdx >= 0) {
      nextSeats[openIdx] = {
        ...nextSeats[openIdx],
        playerType: 'human',
        userId: acceptorUser.id,
        name: acceptorUser.name || 'لاعب',
        avatar: acceptorUser.avatar || '',
        role: acceptorUser.role,
        vipBadge: acceptorUser.vipBadge,
        country: acceptorUser.country,
        countryFlag: acceptorUser.countryFlag,
        joined: true,
      };
      updated = true;
    }
  }
  if (!updated && seats.length > 0) return null;
  const botNames = ['بوت ذكي ⚡', 'بطل اللودو 🤖', 'نجم الطاولة 🌟'];
  let botIdx = 0;
  const finalizedSeats = nextSeats.map((s) => {
    if (s && s.playerType === 'empty') {
      const bName = botNames[botIdx++] || `بوت ${botIdx}`;
      return {
        ...s,
        playerType: 'bot' as const,
        userId: `bot_${s.color}`,
        name: bName,
        avatar: '',
        joined: true,
      };
    }
    return s;
  });
  const nextPlayers = Array.from(
    new Set([
      ...extractPlayersFromMatch(data),
      ...finalizedSeats.filter((s) => s && s.playerType === 'human' && s.userId).map((s) => String(s.userId)),
      acceptorUser.id,
    ])
  );
  const nextPlayerNames = Array.from(
    new Set([
      ...(Array.isArray(data.playerNames) ? data.playerNames.map((n: any) => String(n || '').trim()).filter(Boolean) : []),
      ...finalizedSeats.filter((s) => s && s.playerType === 'human' && s.name).map((s) => String(s.name)),
      acceptorUser.name || 'لاعب',
    ])
  );
  const isWaiting = !data.status || data.status === 'waiting' || data.status === 'lobby';
  return {
    seats: finalizedSeats,
    players: nextPlayers,
    playerNames: nextPlayerNames,
    status: isWaiting ? 'started' : data.status,
    lastActionText: `انضم ${acceptorUser.name || 'لاعب'} إلى طاولة اللودو 🎲`,
    updatedAt: now,
  };
}

export async function respondToLudoInvite(params: {
  userId: string;
  hostId: string;
  matchId: string;
  acceptorUser: User;
  status: 'accepted' | 'declined';
}): Promise<void> {
  const { userId, hostId, matchId, acceptorUser, status } = params;
  if (!userId || !hostId || !matchId) return;
  const now = getServerNowMs();
  try {
    if (status !== 'accepted') {
      if (rtdb) {
        await update(ref(rtdb, `ludoInvites/${matchId}`), {
          status: 'declined',
          updatedAt: now,
        }).catch(() => {});
      }
      markUserNotificationsRead(userId, [`ludo_inv_${matchId}`]).catch(() => {});
      if (db && !isFirestoreQuotaExceeded) {
        setDoc(doc(db, 'users', userId, 'ludo_invites', matchId), { status: 'declined', updatedAt: now }, { merge: true }).catch(() => {});
      }
      return;
    }

    const acceptPayload = {
      id: matchId,
      roomId: matchId,
      matchId,
      hostId,
      acceptorId: acceptorUser.id,
      acceptorName: acceptorUser.name || 'لاعب',
      acceptorAvatar: acceptorUser.avatar || '',
      inviteStatus: 'accepted',
      status: 'unread' as const,
      createdAtMs: now,
      createdAt: now,
    };

    try {
      realtimeSocket.sendLudoAccept(hostId, acceptPayload);
    } catch {}

    let resolvedMatchPatch: Partial<LudoMatchState> | null = null;
    let rtdbRoomExists = false;

    if (rtdb) {
      try {
        const roomSnap = await get(ref(rtdb, `ludoRooms/${matchId}`));
        if (roomSnap.exists() && roomSnap.val() && typeof roomSnap.val() === 'object') {
          rtdbRoomExists = true;
          resolvedMatchPatch = computeAcceptedMatchPatch(roomSnap.val(), acceptorUser, now);
        }
      } catch {}
    }

    if (!resolvedMatchPatch && db && !isFirestoreQuotaExceeded) {
      try {
        const fsSnap = await getDoc(doc(db, 'users', hostId, 'ludo_matches', matchId));
        if (fsSnap.exists()) {
          const baseData = fsSnap.data();
          resolvedMatchPatch = computeAcceptedMatchPatch(baseData, acceptorUser, now);
          if (resolvedMatchPatch && rtdb && !rtdbRoomExists) {
            await set(
              ref(rtdb, `ludoRooms/${matchId}`),
              sanitizeForRtdb({ ...baseData, ...resolvedMatchPatch, id: matchId, roomId: matchId, status: 'started' })
            ).catch(() => {});
            rtdbRoomExists = true;
          }
        }
      } catch {}
    }

    if (!resolvedMatchPatch) {
      resolvedMatchPatch = {
        status: 'started',
        lastActionText: `انضم ${acceptorUser.name || 'لاعب'} إلى طاولة اللودو 🎲`,
        updatedAt: now,
      };
    } else if (resolvedMatchPatch.status !== 'started' && resolvedMatchPatch.status !== 'playing') {
      resolvedMatchPatch = { ...resolvedMatchPatch, status: 'started' };
    }

    if (rtdb) {
      await Promise.allSettled([
        update(ref(rtdb, `ludoInvites/${matchId}`), {
          status: 'accepted',
          updatedAt: now,
        }).catch(() => {}),
        update(ref(rtdb, `ludoRooms/${matchId}`), sanitizeForRtdb(resolvedMatchPatch)).catch(() => {}),
        update(ref(rtdb, `users/${hostId}/ludo_matches/${matchId}`), sanitizeForRtdb(resolvedMatchPatch)).catch(() => {}),
        set(ref(rtdb, `users/${hostId}/ludo_accepts/${matchId}`), sanitizeForRtdb(acceptPayload)).catch(() => {}),
      ]);
    }

    markUserNotificationsRead(userId, [`ludo_inv_${matchId}`]).catch(() => {});

    sendLudoLiveEvent(
      hostId,
      matchId,
      { type: 'match_patch', actorId: acceptorUser.id },
      resolvedMatchPatch,
      [hostId, acceptorUser.id]
    );

    if (db && !isFirestoreQuotaExceeded) {
      const inviteRef = doc(db, 'users', userId, 'ludo_invites', matchId);
      const matchRef = doc(db, 'users', hostId, 'ludo_matches', matchId);
      const acceptRef = doc(db, 'users', hostId, 'ludo_accepts', matchId);

      Promise.allSettled([
        setDoc(inviteRef, { status: 'accepted', updatedAt: now }, { merge: true }).catch(() => {}),
        setDoc(acceptRef, acceptPayload).catch(() => {}),
        setDoc(matchRef, resolvedMatchPatch, { merge: true }).catch(() => {}),
      ]).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `ludoRooms/${matchId}`);
  }
}

export function subscribeToLudoRoomById(
  roomId: string,
  onRoom: (room: LudoMatchState | null) => void
): () => void {
  if (!roomId || !rtdb) return () => {};
  try {
    return onValue(
      ref(rtdb, `ludoRooms/${roomId}`),
      (snap) => {
        const val = snap.val();
        if (!val || typeof val !== 'object') {
          onRoom(null);
          return;
        }
        const resolvedRoomId = String(val.roomId || val.id || roomId);
        onRoom(normalizeLudoMatchData(resolvedRoomId, String(val.hostId || ''), val));
      },
      () => {}
    );
  } catch {
    return () => {};
  }
}

export function subscribeToHostStartedLudoRooms(
  hostUserId: string,
  onRoomStarted: (room: LudoMatchState) => void
): () => void {
  if (!hostUserId || !rtdb) return () => {};
  const mountTime = getServerNowMs();
  const notifiedRoomIds = new Set<string>();

  return onValue(
    ref(rtdb, 'ludoRooms'),
    (snap) => {
      const val = snap.val();
      if (!val || typeof val !== 'object') return;
      Object.entries(val).forEach(([key, raw]: [string, any]) => {
        if (!raw || typeof raw !== 'object') return;
        if (String(raw.hostId || '') !== hostUserId) return;
        const roomType = raw.type || (raw.matchSource === 'random_control' ? 'random' : 'invite');
        if (roomType !== 'invite') return;
        if (raw.status !== 'started' && raw.status !== 'playing') return;
        const updatedMs = resolveTimestampMs(raw.updatedAt ?? raw.createdAt) ?? 0;
        if (updatedMs > 0 && updatedMs < mountTime - 60000) return;
        const roomId = String(raw.roomId || raw.id || key);
        if (notifiedRoomIds.has(roomId)) return;
        notifiedRoomIds.add(roomId);
        onRoomStarted(normalizeLudoMatchData(roomId, hostUserId, raw));
      });
    },
    () => {}
  );
}

export function subscribeToStartedRandomLudoRooms(
  userId: string,
  sinceMs: number,
  onRoomMatched: (room: LudoMatchState) => void
): () => void {
  if (!userId || !rtdb) return () => {};
  const notifiedRoomIds = new Set<string>();

  return onValue(
    ref(rtdb, 'ludoRooms'),
    (snap) => {
      const val = snap.val();
      if (!val || typeof val !== 'object') return;
      Object.entries(val).forEach(([key, raw]: [string, any]) => {
        if (!raw || typeof raw !== 'object') return;
        const roomType = raw.type || (raw.matchSource === 'random_control' ? 'random' : 'invite');
        if (roomType !== 'random') return;
        if (raw.status !== 'started' && raw.status !== 'playing') return;
        const players = extractPlayersFromMatch(raw);
        if (!players.includes(userId)) return;
        const createdMs = resolveTimestampMs(raw.createdAt ?? raw.updatedAt) ?? 0;
        if (sinceMs > 0 && createdMs > 0 && createdMs < sinceMs - 15000) return;
        const roomId = String(raw.roomId || raw.id || key);
        if (notifiedRoomIds.has(roomId)) return;
        notifiedRoomIds.add(roomId);
        onRoomMatched(normalizeLudoMatchData(roomId, String(raw.hostId || ''), raw));
      });
    },
    () => {}
  );
}

export function subscribeToLudoAccepts(
  hostId: string,
  onAccepts: (accepts: LudoAcceptNotice[]) => void
): () => void {
  if (!hostId) return () => {};
  const fsMap = new Map<string, LudoAcceptNotice>();
  const rtdbMap = new Map<string, LudoAcceptNotice>();
  const seenMatchIds = new Set<string>();

  const emitMerged = () => {
    const now = getServerNowMs();
    const merged = new Map<string, LudoAcceptNotice>();
    [...fsMap.values(), ...rtdbMap.values()].forEach((acc) => {
      if (!acc?.matchId || seenMatchIds.has(acc.matchId)) return;
      if (acc.status !== 'unread') {
        seenMatchIds.add(acc.matchId);
        return;
      }
      const existing = merged.get(acc.matchId);
      if (!existing || (acc.createdAt || 0) >= (existing.createdAt || 0)) {
        merged.set(acc.matchId, acc);
      }
    });
    const list = Array.from(merged.values())
      .filter((a) => now - (a.createdAt || now) < 180000)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    onAccepts(list);
  };

  let unsubFs: (() => void) | null = null;
  if (db && !isFirestoreQuotaExceeded) {
    try {
      const q = query(
        collection(db, 'users', hostId, 'ludo_accepts'),
        where('status', '==', 'unread')
      );
      unsubFs = onSnapshot(
        q,
        (snap) => {
          try {
            const now = getServerNowMs();
            fsMap.clear();
            snap.docs
              .filter((d) => {
                const data = d.data() as any;
                return data.inviteStatus === 'accepted';
              })
              .forEach((d) => {
                const data = d.data() as any;
                const matchId = String(data.matchId || d.id);
                fsMap.set(matchId, {
                  id: data.id || d.id,
                  matchId,
                  hostId: String(data.hostId || hostId),
                  acceptorId: String(data.acceptorId || ''),
                  acceptorName: String(data.acceptorName || 'لاعب'),
                  acceptorAvatar: data.acceptorAvatar || '',
                  status: (data.status || 'unread') as LudoAcceptNotice['status'],
                  createdAt: resolveTimestampMs(data.createdAtMs ?? data.createdAt) ?? now,
                });
              });
            emitMerged();
          } catch (cbErr) {
            handleFirestoreError(cbErr, OperationType.LIST, `users/${hostId}/ludo_accepts`);
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `users/${hostId}/ludo_accepts`);
        }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `users/${hostId}/ludo_accepts`);
    }
  }

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdb = onValue(
        ref(rtdb, `users/${hostId}/ludo_accepts`),
        (snap) => {
          const val = snap.val();
          const now = getServerNowMs();
          rtdbMap.clear();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([key, raw]: [string, any]) => {
              if (!raw || typeof raw !== 'object') return;
              if (raw.inviteStatus !== 'accepted') return;
              const matchId = String(raw.matchId || key);
              const status = (raw.status || 'unread') as LudoAcceptNotice['status'];
              if (status !== 'unread') {
                seenMatchIds.add(matchId);
                return;
              }
              rtdbMap.set(matchId, {
                id: raw.id || key,
                matchId,
                hostId: String(raw.hostId || hostId),
                acceptorId: String(raw.acceptorId || ''),
                acceptorName: String(raw.acceptorName || 'لاعب'),
                acceptorAvatar: raw.acceptorAvatar || '',
                status,
                createdAt: resolveTimestampMs(raw.createdAtMs ?? raw.createdAt) ?? now,
              });
            });
          }
          emitMerged();
        },
        () => {}
      );
    } catch {}
  }

  return () => {
    if (unsubFs) unsubFs();
    if (unsubRtdb) unsubRtdb();
  };
}

export async function markLudoAcceptSeen(hostId: string, matchId: string): Promise<void> {
  if (!hostId || !matchId) return;
  const seenPatch = { status: 'seen', seenAtMs: getServerNowMs() };
  const tasks: Promise<unknown>[] = [];
  if (rtdb) {
    tasks.push(
      update(ref(rtdb, `users/${hostId}/ludo_accepts/${matchId}`), seenPatch).catch(() => {})
    );
  }
  if (db && !isFirestoreQuotaExceeded) {
    tasks.push(
      setDoc(doc(db, 'users', hostId, 'ludo_accepts', matchId), seenPatch, { merge: true }).catch((err) => {
        handleFirestoreError(err, OperationType.UPDATE, `users/${hostId}/ludo_accepts/${matchId}`);
      })
    );
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export async function sendLudoReaction(
  hostId: string,
  matchId: string,
  reaction: LudoReaction
): Promise<void> {
  if (!matchId) return;
  const payload = {
    latestReaction: reaction,
    updatedAt: getServerNowMs(),
  };
  const tasks: Promise<unknown>[] = [];
  if (rtdb) {
    tasks.push(
      update(ref(rtdb, `ludoRooms/${matchId}`), sanitizeForRtdb(payload)).catch(() => {})
    );
    if (hostId) {
      tasks.push(
        update(ref(rtdb, `users/${hostId}/ludo_matches/${matchId}`), sanitizeForRtdb(payload)).catch(() => {})
      );
    }
  }
  if (db && hostId && !isFirestoreQuotaExceeded) {
    tasks.push(
      setDoc(doc(db, 'users', hostId, 'ludo_matches', matchId), payload, { merge: true }).catch((err) => {
        handleFirestoreError(err, OperationType.UPDATE, `users/${hostId}/ludo_matches/${matchId}`);
      })
    );
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export async function createAndSendPendingLudoInvite(params: {
  hostUser: User;
  targetUser: User;
  playerCount?: LudoPlayerCount;
  wager?: number;
}): Promise<string> {
  const { hostUser, targetUser, playerCount = 2, wager = 0 } = params;
  if (!hostUser?.id || !targetUser?.id) return '';
  const effectiveCount: LudoPlayerCount = normalizePlayerCount(playerCount);
  const now = getServerNowMs();
  const matchId = `ludo_${now}_${Math.random().toString(36).slice(2, 6)}`;
  const colors = getSeatColorsForCount(effectiveCount);
  const seats: LudoSeat[] = colors.map((color, idx) => {
    if (idx === 0) {
      return {
        color,
        playerType: 'human',
        userId: hostUser.id,
        name: hostUser.name,
        avatar: hostUser.avatar || '',
        role: hostUser.role,
        vipBadge: hostUser.vipBadge,
        country: hostUser.country,
        countryFlag: hostUser.countryFlag,
        joined: true,
      };
    }
    if (idx === 1) {
      return {
        color,
        playerType: 'human',
        userId: targetUser.id,
        name: targetUser.name,
        avatar: targetUser.avatar || '',
        role: targetUser.role,
        vipBadge: targetUser.vipBadge,
        country: targetUser.country,
        countryFlag: targetUser.countryFlag,
        joined: false,
      };
    }
    return {
      color,
      playerType: 'empty',
      userId: '',
      name: `في انتظار لاعب`,
      avatar: '',
      joined: false,
    };
  });
  const match: LudoMatchState = {
    id: matchId,
    roomId: matchId,
    hostId: hostUser.id,
    hostName: hostUser.name,
    playerCount: effectiveCount,
    wager: Number(wager) || 0,
    status: 'waiting',
    type: 'invite',
    players: [hostUser.id, targetUser.id],
    playerNames: [hostUser.name || 'عضو شات مصر', targetUser.name || 'لاعب'],
    matchSource: 'invite',
    seats,
    tokens: createInitialTokens(),
    turnIndex: 0,
    diceValue: null,
    phase: 'roll',
    consecutiveSixes: 0,
    golden7Used: false,
    lastActionText: 'طاولة اللودو جاهزة • في انتظار قبول الدعوة 🎲',
    winnerColor: null,
    finishOrder: [],
    coinsAwarded: false,
    createdAt: now,
    updatedAt: now,
  };
  await createLudoMatch(match);
  await sendLudoInvite({
    matchId,
    hostUser,
    targetUserId: targetUser.id,
    targetUserName: targetUser.name,
    seatColor: seats[1]?.color || 'yellow',
    playerCount: effectiveCount,
    wager: Number(wager) || 0,
  });
  return matchId;
}

// ============================================================================
// Live Random Player Matchmaking ("/ludoQueue" + "/ludoRooms")
// ============================================================================

export async function joinLudoMatchmakingQueue(
  user: User,
  wager: number = 0,
  desiredPlayerCount: LudoPlayerCount = 2
): Promise<void> {
  if (!user?.id) return;
  const now = getServerNowMs();
  const normalizedCount = normalizePlayerCount(desiredPlayerCount);
  const entryPayload = {
    id: user.id,
    uid: user.id,
    userId: user.id,
    name: user.name || 'عضو شات مصر',
    userName: user.name || 'عضو شات مصر',
    avatar: user.avatar || '',
    userAvatar: user.avatar || '',
    role: user.role || 'member',
    userRole: user.role || 'member',
    vipBadge: user.vipBadge || '',
    country: user.country || 'مصر',
    countryFlag: user.countryFlag || '🇪🇬',
    wager: Number(wager) || 0,
    betCoins: Number(wager) || 0,
    desiredPlayerCount: normalizedCount,
    playerCount: normalizedCount,
    status: 'waiting',
    joinedAt: now,
    updatedAt: now,
  };

  const tasks: Promise<unknown>[] = [
    fetchWithLudoIdentity('/api/ludo/queue/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry: entryPayload }),
    }).catch(() => {}),
  ];

  if (rtdb) {
    try {
      const queueRef = ref(rtdb, `ludoQueue/${user.id}`);
      onDisconnect(queueRef).remove().catch(() => {});
      tasks.push(set(queueRef, sanitizeForRtdb(entryPayload)).catch(() => {}));
    } catch {}
  }

  await Promise.allSettled(tasks);
}

export async function refreshLudoMatchmakingHeartbeat(userId: string): Promise<void> {
  if (!userId) return;
  const now = getServerNowMs();
  fetchWithLudoIdentity('/api/ludo/queue/heartbeat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  }).catch(() => {});
  if (rtdb) {
    rtdbRunTransaction(ref(rtdb, `ludoQueue/${userId}`), (current) => {
      if (!current || typeof current !== 'object' || current.status !== 'waiting') {
        return;
      }
      return sanitizeForRtdb({
        ...current,
        updatedAt: now,
      });
    }).catch(() => {});
  }
}

export async function leaveLudoMatchmakingQueue(userId: string): Promise<void> {
  if (!userId) return;
  const tasks: Promise<unknown>[] = [
    fetchWithLudoIdentity('/api/ludo/queue/leave', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    }).catch(() => {}),
  ];
  if (rtdb) {
    tasks.push(remove(ref(rtdb, `ludoQueue/${userId}`)).catch(() => {}));
  }
  await Promise.allSettled(tasks);
}

export function subscribeToLudoMatchmakingQueue(
  onUpdate: (waitingList: LudoMatchmakingQueueEntry[], allEntries: LudoMatchmakingQueueEntry[]) => void
): () => void {
  const rtdbEntries = new Map<string, LudoMatchmakingQueueEntry>();
  const serverEntries = new Map<string, LudoMatchmakingQueueEntry>();

  const mapRawEntry = (id: string, data: any, now: number): LudoMatchmakingQueueEntry => ({
    id,
    uid: String(data?.uid || data?.userId || id),
    userId: String(data?.uid || data?.userId || id),
    name: String(data?.name || data?.userName || 'لاعب'),
    avatar: data?.avatar || data?.userAvatar || '',
    role: data?.role || data?.userRole || 'member',
    vipBadge: data?.vipBadge || '',
    country: data?.country || 'مصر',
    countryFlag: data?.countryFlag || '🇪🇬',
    wager: Number(data?.wager ?? data?.betCoins) || 0,
    desiredPlayerCount: normalizePlayerCount(data?.desiredPlayerCount ?? data?.playerCount),
    status: (data?.status || 'waiting') as LudoMatchmakingQueueEntry['status'],
    matchedMatchId: data?.matchedMatchId || data?.matchId || '',
    matchedHostId: data?.matchedHostId || data?.hostId || '',
    pairedWithId: data?.pairedWithId || data?.opponentId || '',
    pairedWithName: data?.pairedWithName || data?.opponentName || '',
    joinedAt: resolveTimestampMs(data?.joinedAt) ?? now,
    updatedAt: resolveTimestampMs(data?.updatedAt ?? data?.joinedAt) ?? now,
  });

  const emitMerged = () => {
    const now = getServerNowMs();
    const merged = new Map<string, LudoMatchmakingQueueEntry>();
    [serverEntries, rtdbEntries].forEach((sourceMap) => {
      sourceMap.forEach((v, k) => {
        const prev = merged.get(k);
        if (!prev || (v.updatedAt || 0) >= (prev.updatedAt || 0) || v.status === 'matched') {
          merged.set(k, v);
        }
      });
    });
    const allEntries = Array.from(merged.values());
    const waitingList = allEntries
      .filter((e) => e.status === 'waiting' && now - (e.updatedAt || e.joinedAt || now) < 120000)
      .sort((a, b) => (a.joinedAt || a.updatedAt || 0) - (b.joinedAt || b.updatedAt || 0));
    onUpdate(waitingList, allEntries);
  };

  const applyServerEntries = (rawEntries: any[]) => {
    const now = getServerNowMs();
    serverEntries.clear();
    if (Array.isArray(rawEntries)) {
      rawEntries.forEach((raw: any) => {
        const uid = String(raw?.uid || raw?.userId || '');
        if (!uid) return;
        serverEntries.set(uid, mapRawEntry(uid, raw, now));
      });
    }
    emitMerged();
  };

  const fetchServerQueue = () => {
    fetchWithLudoIdentity('/api/ludo/queue', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok && Array.isArray(data.entries)) {
          applyServerEntries(data.entries);
        }
      })
      .catch(() => {});
  };
  fetchServerQueue();

  const unsubWsQueue = realtimeSocket.subscribeToLudoQueue((entries) => {
    applyServerEntries(entries);
  });

  const unsubReconnect = realtimeSocket.subscribeToReconnectSuccess(() => {
    fetchServerQueue();
  });

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdb = onValue(
        ref(rtdb, 'ludoQueue'),
        (snap) => {
          const val = snap.val();
          const now = getServerNowMs();
          rtdbEntries.clear();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([id, raw]: [string, any]) => {
              if (!raw || typeof raw !== 'object' || !raw.status) return;
              rtdbEntries.set(id, mapRawEntry(id, raw, now));
            });
          }
          emitMerged();
        },
        () => {}
      );
    } catch {}
  }

  return () => {
    unsubWsQueue();
    unsubReconnect();
    if (unsubRtdb) unsubRtdb();
  };
}

export async function tryPairWithWaitingLudoPlayer(
  currentUser: User,
  opponentEntry: LudoMatchmakingQueueEntry,
  desiredPlayerCount?: LudoPlayerCount,
  extraWaitingOpponents: LudoMatchmakingQueueEntry[] = []
): Promise<{ hostId: string; matchId: string } | null> {
  if (!currentUser?.id || !opponentEntry?.userId || currentUser.id === opponentEntry.userId) {
    return null;
  }
  const now = getServerNowMs();
  const matchId = `ludo_ctrl_${now}_${Math.random().toString(36).slice(2, 6)}`;
  const hostId = currentUser.id;
  const targetCount = normalizePlayerCount(
    desiredPlayerCount || opponentEntry.desiredPlayerCount || 2
  );
  const seatColors = getSeatColorsForCount(targetCount);
  const extraNeeded = Math.max(0, seatColors.length - 2);
  const extraCandidates = extraWaitingOpponents
    .filter((e) => e?.userId && e.userId !== currentUser.id && e.userId !== opponentEntry.userId && e.status === 'waiting')
    .slice(0, extraNeeded);

  const buildCandidateMatchDoc = (oppData: any = opponentEntry, extras: LudoMatchmakingQueueEntry[] = extraCandidates): LudoMatchState => {
    const seats: LudoSeat[] = [
      {
        color: seatColors[0],
        playerType: 'human',
        userId: currentUser.id,
        name: currentUser.name || 'لاعب 1',
        avatar: currentUser.avatar || '',
        role: currentUser.role || 'member',
        vipBadge: currentUser.vipBadge || '',
        country: currentUser.country || 'مصر',
        countryFlag: currentUser.countryFlag || '🇪🇬',
        joined: true,
      },
      {
        color: seatColors[1],
        playerType: 'human',
        userId: opponentEntry.userId,
        name: String(oppData?.name || opponentEntry.name || 'منافس'),
        avatar: String(oppData?.avatar || opponentEntry.avatar || ''),
        role: oppData?.role || opponentEntry.role || 'member',
        vipBadge: oppData?.vipBadge || opponentEntry.vipBadge || '',
        country: oppData?.country || opponentEntry.country || 'مصر',
        countryFlag: oppData?.countryFlag || opponentEntry.countryFlag || '🇪🇬',
        joined: true,
      },
    ];

    for (let i = 2; i < seatColors.length; i++) {
      const color = seatColors[i];
      const extraHuman = extras[i - 2];
      if (extraHuman) {
        seats.push({
          color,
          playerType: 'human',
          userId: extraHuman.userId,
          name: String(extraHuman.name || `منافس ${i}`),
          avatar: String(extraHuman.avatar || ''),
          role: extraHuman.role || 'member',
          vipBadge: extraHuman.vipBadge || '',
          country: extraHuman.country || 'مصر',
          countryFlag: extraHuman.countryFlag || '🇪🇬',
          joined: true,
        });
      } else {
        seats.push({
          color,
          playerType: 'bot',
          userId: `bot_${color}_${i}`,
          name: `بوت ذكي ${i}`,
          joined: true,
        });
      }
    }

    const humanPlayers = seats
      .filter((s) => s.playerType === 'human' && s.userId)
      .map((s) => s.userId);

    return {
      id: matchId,
      roomId: matchId,
      hostId,
      hostName: currentUser.name || 'لاعب',
      playerCount: targetCount,
      wager: 0,
      status: 'started',
      type: 'random',
      players: humanPlayers,
      matchSource: 'random_control',
      seats,
      tokens: createInitialTokens(),
      turnIndex: 0,
      diceValue: null,
      phase: 'roll',
      consecutiveSixes: 0,
      golden7Used: false,
      lastActionText:
        targetCount > 2
          ? `⚡ مواجهة عشوائية (${targetCount} لاعبين): ${currentUser.name} والمنافسون!`
          : `⚡ مواجهة عشوائية مباشرة: ${currentUser.name} ضد ${seats[1].name}!`,
      winnerColor: null,
      finishOrder: [],
      coinsAwarded: false,
      createdAt: now,
      updatedAt: now,
    };
  };

  // 1) Atomic RTDB pairing on `/ludoQueue/{uid}` -> write `/ludoRooms/{roomId}` FIRST -> mark both matched -> clean queue after brief window
  if (rtdb) {
    try {
      const oppRef = ref(rtdb, `ludoQueue/${opponentEntry.userId}`);
      let claimedOppData: any = null;
      const oppTx = await rtdbRunTransaction(oppRef, (current) => {
        if (!current || typeof current !== 'object') return;
        const oppUid = String(current.uid || current.userId || opponentEntry.userId);
        if (oppUid === currentUser.id) return;
        if (current.status !== 'waiting') return;
        const lastActive = resolveTimestampMs(current.updatedAt ?? current.joinedAt) ?? now;
        if (now - lastActive > 120000) return;
        claimedOppData = current;
        return sanitizeForRtdb({
          ...current,
          status: 'matched',
          matchedMatchId: matchId,
          matchedHostId: hostId,
          pairedWithId: currentUser.id,
          pairedWithName: currentUser.name || 'منافس',
          updatedAt: now,
        });
      });

      if (oppTx.committed && claimedOppData) {
        const verifiedExtras: LudoMatchmakingQueueEntry[] = [];
        for (const extra of extraCandidates) {
          try {
            let claimedExtraData: any = null;
            const exTx = await rtdbRunTransaction(ref(rtdb, `ludoQueue/${extra.userId}`), (curEx) => {
              if (!curEx || typeof curEx !== 'object' || curEx.status !== 'waiting') return;
              claimedExtraData = curEx;
              return sanitizeForRtdb({
                ...curEx,
                status: 'matched',
                matchedMatchId: matchId,
                matchedHostId: hostId,
                pairedWithId: currentUser.id,
                pairedWithName: currentUser.name || 'منافس',
                updatedAt: now,
              });
            });
            if (exTx.committed && claimedExtraData) {
              verifiedExtras.push({ ...extra, ...claimedExtraData });
            }
          } catch {}
        }

        const roomDoc = buildCandidateMatchDoc(claimedOppData, verifiedExtras);
        // Write `/ludoRooms/{matchId}` FIRST so both players can read the active started room immediately
        await set(ref(rtdb, `ludoRooms/${matchId}`), sanitizeForRtdb(roomDoc));

        // Update self queue entry to `matched` as well before cleanup so all listeners agree
        await update(ref(rtdb, `ludoQueue/${currentUser.id}`), sanitizeForRtdb({
          status: 'matched',
          matchedMatchId: matchId,
          matchedHostId: hostId,
          pairedWithId: opponentEntry.userId,
          pairedWithName: String(claimedOppData?.name || opponentEntry.name || 'منافس'),
          updatedAt: now,
        })).catch(() => {});

        fetchWithLudoIdentity('/api/ludo/matches', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ match: roomDoc }),
        }).catch(() => {});
        fetchWithLudoIdentity('/api/ludo/queue/leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: currentUser.id }),
        }).catch(() => {});
        fetchWithLudoIdentity('/api/ludo/queue/leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: opponentEntry.userId }),
        }).catch(() => {});

        if (db && !isFirestoreQuotaExceeded) {
          setDoc(doc(db, 'users', hostId, 'ludo_matches', matchId), roomDoc, { merge: true }).catch(() => {});
        }

        // Brief delay before removing queue nodes so the peer client's RTDB listener reliably reads `status: 'matched'`
        const rtdbInstance = rtdb;
        const pairedIdsToClean = [
          currentUser.id,
          opponentEntry.userId,
          ...verifiedExtras.map((ex) => ex.userId),
        ];
        setTimeout(() => {
          pairedIdsToClean.forEach((uid) => {
            remove(ref(rtdbInstance, `ludoQueue/${uid}`)).catch(() => {});
          });
        }, 1500);

        return { hostId, matchId };
      }
    } catch {}
  }

  // 2) Fallback: Express server pairing (if RTDB unavailable or offline fallback)
  try {
    const initialMatch = buildCandidateMatchDoc(opponentEntry, extraCandidates);
    const pairResp = await fetchWithLudoIdentity('/api/ludo/queue/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requesterId: currentUser.id,
        opponentId: opponentEntry.userId,
        match: initialMatch,
      }),
    });
    if (pairResp.ok) {
      const pairJson = await pairResp.json();
      if (pairJson?.ok && pairJson.matchId && pairJson.hostId) {
        const resolvedHostId = String(pairJson.hostId);
        const resolvedMatchId = String(pairJson.matchId);
        const resolvedMatch: LudoMatchState = {
          ...(pairJson.match || initialMatch),
          id: resolvedMatchId,
          roomId: resolvedMatchId,
          type: 'random',
          status: 'started',
        };
        if (rtdb && !pairJson.alreadyMatched) {
          await set(ref(rtdb, `ludoRooms/${resolvedMatchId}`), sanitizeForRtdb(resolvedMatch)).catch(() => {});
          await Promise.allSettled([
            remove(ref(rtdb, `ludoQueue/${currentUser.id}`)).catch(() => {}),
            remove(ref(rtdb, `ludoQueue/${opponentEntry.userId}`)).catch(() => {}),
          ]);
        }
        return { hostId: resolvedHostId, matchId: resolvedMatchId };
      }
    }
  } catch {}

  return null;
}
