import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { get, onDisconnect, onValue, ref, remove, runTransaction as rtdbRunTransaction, set, update } from 'firebase/database';
import { db, handleFirestoreError, OperationType, rtdb } from '../../services/firebase';
import { realtimeSocket } from '../../services/realtimeSocket';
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

function normalizeLudoMatchData(id: string, hostId: string, data: any): LudoMatchState {
  return {
    id,
    hostId: String(data?.hostId || hostId),
    hostName: String(data?.hostName || 'لاعب'),
    playerCount: normalizePlayerCount(data?.playerCount),
    wager: Number(data?.wager) || 0,
    status: (data?.status || 'lobby') as LudoMatchState['status'],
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
  const payload = {
    ...match,
    createdAt: match.createdAt || now,
    updatedAt: now,
  };
  const tasks: Promise<unknown>[] = [
    fetch('/api/ludo/matches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match: payload }),
    }).catch(() => {}),
  ];
  if (rtdb) {
    tasks.push(
      set(ref(rtdb, `users/${match.hostId}/ludo_matches/${match.id}`), sanitizeForRtdb(payload)).catch(() => {})
    );
  }
  if (db) {
    tasks.push(
      setDoc(doc(db, 'users', match.hostId, 'ludo_matches', match.id), payload).catch((err) => {
        handleFirestoreError(err, OperationType.CREATE, `users/${match.hostId}/ludo_matches/${match.id}`);
      })
    );
  }
  await Promise.allSettled(tasks);
}

export async function updateLudoMatch(
  hostId: string,
  matchId: string,
  patch: Partial<LudoMatchState>
): Promise<void> {
  if (!hostId || !matchId) return;
  const payload = {
    ...patch,
    updatedAt: getServerNowMs(),
  };
  const tasks: Promise<unknown>[] = [
    fetch(`/api/ludo/matches/${encodeURIComponent(hostId)}/${encodeURIComponent(matchId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patch: payload }),
    }).catch(() => {}),
  ];
  if (rtdb) {
    tasks.push(
      update(ref(rtdb, `users/${hostId}/ludo_matches/${matchId}`), sanitizeForRtdb(payload)).catch(() => {})
    );
  }
  if (db) {
    tasks.push(
      setDoc(doc(db, 'users', hostId, 'ludo_matches', matchId), payload, { merge: true }).catch((err) => {
        handleFirestoreError(err, OperationType.UPDATE, `users/${hostId}/ludo_matches/${matchId}`);
      })
    );
  }
  await Promise.allSettled(tasks);
}

export function subscribeToLudoMatch(
  hostId: string,
  matchId: string,
  onMatch: (match: LudoMatchState | null) => void
): () => void {
  if (!hostId || !matchId) return () => {};
  let latestFs: LudoMatchState | null | undefined = undefined;
  let latestRtdb: LudoMatchState | null | undefined = undefined;
  let latestServer: LudoMatchState | null | undefined = undefined;
  let lastEmittedSig = '';

  const emitBest = () => {
    const candidates = [latestServer, latestRtdb, latestFs].filter(
      (m): m is LudoMatchState => Boolean(m && typeof m === 'object')
    );
    let best: LudoMatchState | null = null;
    if (candidates.length > 0) {
      best = candidates.reduce((acc, cur) =>
        (cur.updatedAt || 0) >= (acc.updatedAt || 0) ? cur : acc
      );
    } else if (latestServer === null && latestFs === null && (latestRtdb === null || latestRtdb === undefined)) {
      best = null;
    } else if (latestFs === null && latestRtdb === null && latestServer === undefined) {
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

  const fetchServerMatch = () => {
    fetch(`/api/ludo/matches/${encodeURIComponent(hostId)}/${encodeURIComponent(matchId)}`, {
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok && data.match) {
          latestServer = normalizeLudoMatchData(matchId, hostId, data.match);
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
      latestServer = normalizeLudoMatchData(matchId, hostId, rawMatch);
      emitBest();
    }
  });

  const unsubReconnect = realtimeSocket.subscribeToReconnectSuccess(() => {
    fetchServerMatch();
  });

  let unsubFs: (() => void) | null = null;
  if (db) {
    try {
      unsubFs = onSnapshot(
        doc(db, 'users', hostId, 'ludo_matches', matchId),
        (snap) => {
          try {
            latestFs = snap.exists() ? normalizeLudoMatchData(snap.id, hostId, snap.data()) : null;
            emitBest();
          } catch (cbErr) {
            handleFirestoreError(cbErr, OperationType.GET, `users/${hostId}/ludo_matches/${matchId}`);
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, `users/${hostId}/ludo_matches/${matchId}`);
        }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${hostId}/ludo_matches/${matchId}`);
    }
  }

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdb = onValue(
        ref(rtdb, `users/${hostId}/ludo_matches/${matchId}`),
        (snap) => {
          const val = snap.val();
          latestRtdb = val && typeof val === 'object' ? normalizeLudoMatchData(matchId, hostId, val) : null;
          emitBest();
        },
        () => {}
      );
    } catch {}
  }

  return () => {
    unsubWsMatch();
    unsubReconnect();
    if (unsubFs) unsubFs();
    if (unsubRtdb) unsubRtdb();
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

  if (rtdb && hostId) {
    try {
      set(
        ref(rtdb, `users/${hostId}/ludo_sync/${matchId}/latest_event`),
        sanitizeForRtdb({
          eventId,
          matchId,
          hostId,
          ts,
          event: enrichedEvent,
          patch: patch || null,
        })
      ).catch(() => {});
    } catch {}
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
  let unsubRtdb: (() => void) | null = null;
  if (rtdb && hostId) {
    try {
      unsubRtdb = onValue(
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

  return () => {
    unsubSocket();
    if (unsubRtdb) unsubRtdb();
  };
}

export async function sendLudoInvite(params: {
  matchId: string;
  hostUser: User;
  targetUserId: string;
  seatColor?: LudoColor;
  playerCount: LudoPlayerCount;
  wager: number;
}): Promise<void> {
  const { matchId, hostUser, targetUserId, seatColor, playerCount, wager } = params;
  if (!matchId || !hostUser?.id || !targetUserId) return;
  const now = getServerNowMs();
  const baseInvite = {
    id: matchId,
    matchId,
    hostId: hostUser.id,
    hostName: hostUser.name || 'عضو شات مصر',
    hostAvatar: hostUser.avatar || '',
    targetId: targetUserId,
    receiverId: targetUserId,
    toId: targetUserId,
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
  const tasks: Promise<unknown>[] = [];
  if (rtdb) {
    tasks.push(
      set(ref(rtdb, `users/${targetUserId}/ludo_invites/${matchId}`), sanitizeForRtdb(baseInvite)).catch(() => {})
    );
  }
  if (db) {
    tasks.push(
      setDoc(doc(db, 'users', targetUserId, 'ludo_invites', matchId), {
        ...baseInvite,
        createdAt: serverTimestamp(),
      }).catch((err) => {
        handleFirestoreError(err, OperationType.CREATE, `users/${targetUserId}/ludo_invites/${matchId}`);
      })
    );
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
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
      if (!inv?.matchId || closedIds.has(inv.matchId)) return;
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

  let unsubFs: (() => void) | null = null;
  if (db) {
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
            const activeIds = new Set<string>();
            fsMap.clear();
            snap.docs.forEach((d) => {
              const data = d.data() as any;
              const matchId = String(data.matchId || d.id);
              activeIds.add(matchId);
              fsMap.set(matchId, {
                id: data.id || d.id,
                matchId,
                hostId: String(data.hostId || ''),
                hostName: String(data.hostName || 'عضو شات مصر'),
                hostAvatar: data.hostAvatar || '',
                targetId: String(data.targetId || data.receiverId || data.toId || userId),
                seatColor: (data.seatColor || 'yellow') as LudoColor,
                playerCount: normalizePlayerCount(data.playerCount),
                wager: Number(data.wager) || 0,
                status: (data.status || 'pending') as LudoInvite['status'],
                createdAt: resolveTimestampMs(data.createdAt ?? data.createdAtMs) ?? now,
                updatedAt: resolveTimestampMs(data.updatedAt) ?? now,
              });
            });
            // If Firestore previously had an entry and removed it from pending, keep it closed unless RTDB is strictly newer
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

  let unsubRtdb: (() => void) | null = null;
  if (rtdb) {
    try {
      unsubRtdb = onValue(
        ref(rtdb, `users/${userId}/ludo_invites`),
        (snap) => {
          const val = snap.val();
          const now = getServerNowMs();
          rtdbMap.clear();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([key, raw]: [string, any]) => {
              if (!raw || typeof raw !== 'object') return;
              const matchId = String(raw.matchId || key);
              const status = (raw.status || 'pending') as LudoInvite['status'];
              if (status !== 'pending') {
                closedIds.add(matchId);
                return;
              }
              rtdbMap.set(matchId, {
                id: raw.id || key,
                matchId,
                hostId: String(raw.hostId || ''),
                hostName: String(raw.hostName || 'عضو شات مصر'),
                hostAvatar: raw.hostAvatar || '',
                targetId: String(raw.targetId || raw.receiverId || raw.toId || userId),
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

  return () => {
    if (unsubFs) unsubFs();
    if (unsubRtdb) unsubRtdb();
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
  if (!updated) return null;
  const allHumansReady = nextSeats.every((s) => s.playerType === 'bot' || s.joined);
  return {
    seats: nextSeats,
    status: data.status === 'lobby' && allHumansReady ? 'playing' : data.status,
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
      const declineTasks: Promise<unknown>[] = [];
      if (rtdb) {
        declineTasks.push(
          update(ref(rtdb, `users/${userId}/ludo_invites/${matchId}`), {
            status,
            updatedAt: now,
          }).catch(() => {})
        );
      }
      if (db) {
        declineTasks.push(
          setDoc(doc(db, 'users', userId, 'ludo_invites', matchId), { status, updatedAt: now }, { merge: true }).catch(() => {})
        );
      }
      await Promise.allSettled(declineTasks);
      return;
    }

    const acceptPayload = {
      id: matchId,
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
    const writes: Promise<unknown>[] = [];

    if (rtdb) {
      writes.push(
        update(ref(rtdb, `users/${userId}/ludo_invites/${matchId}`), {
          status: 'accepted',
          updatedAt: now,
        }).catch(() => {}),
        set(ref(rtdb, `users/${hostId}/ludo_accepts/${matchId}`), sanitizeForRtdb(acceptPayload)).catch(() => {}),
        rtdbRunTransaction(ref(rtdb, `users/${hostId}/ludo_matches/${matchId}`), (current) => {
          if (!current || typeof current !== 'object') return current;
          const patch = computeAcceptedMatchPatch(current, acceptorUser, now);
          if (!patch) return current;
          resolvedMatchPatch = patch;
          return sanitizeForRtdb({
            ...current,
            ...patch,
          });
        }).catch(() => {})
      );
    }

    if (db) {
      const inviteRef = doc(db, 'users', userId, 'ludo_invites', matchId);
      const matchRef = doc(db, 'users', hostId, 'ludo_matches', matchId);
      const acceptRef = doc(db, 'users', hostId, 'ludo_accepts', matchId);

      writes.push(
        setDoc(inviteRef, { status: 'accepted', updatedAt: now }, { merge: true }).catch(() => {}),
        setDoc(acceptRef, acceptPayload).catch(() => {}),
        runTransaction(db, async (tx) => {
          const snap = await tx.get(matchRef);
          if (!snap.exists()) return;
          const patch = computeAcceptedMatchPatch(snap.data(), acceptorUser, now);
          if (!patch) return;
          resolvedMatchPatch = patch;
          tx.set(matchRef, patch, { merge: true });
        }).catch(() => {})
      );
    }

    if (writes.length > 0) {
      await Promise.allSettled(writes);
    }

    // Fallback cross-backend mirror if match existed only in one backend during transaction
    if (!resolvedMatchPatch && rtdb) {
      try {
        const rtdbSnap = await get(ref(rtdb, `users/${hostId}/ludo_matches/${matchId}`));
        if (rtdbSnap.exists()) {
          resolvedMatchPatch = computeAcceptedMatchPatch(rtdbSnap.val(), acceptorUser, now);
        }
      } catch {}
    }
    if (!resolvedMatchPatch && db) {
      try {
        const fsSnap = await getDoc(doc(db, 'users', hostId, 'ludo_matches', matchId));
        if (fsSnap.exists()) {
          resolvedMatchPatch = computeAcceptedMatchPatch(fsSnap.data(), acceptorUser, now);
        }
      } catch {}
    }

    if (resolvedMatchPatch) {
      const mirrorWrites: Promise<unknown>[] = [];
      if (rtdb) {
        mirrorWrites.push(
          update(
            ref(rtdb, `users/${hostId}/ludo_matches/${matchId}`),
            sanitizeForRtdb(resolvedMatchPatch)
          ).catch(() => {})
        );
      }
      if (db) {
        mirrorWrites.push(
          setDoc(doc(db, 'users', hostId, 'ludo_matches', matchId), resolvedMatchPatch, { merge: true }).catch(() => {})
        );
      }
      sendLudoLiveEvent(
        hostId,
        matchId,
        { type: 'match_patch', actorId: acceptorUser.id },
        resolvedMatchPatch,
        [hostId, acceptorUser.id]
      );
      if (mirrorWrites.length > 0) {
        await Promise.allSettled(mirrorWrites);
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${hostId}/ludo_matches/${matchId}`);
  }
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
  if (db) {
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
  if (db) {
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
  if (!hostId || !matchId) return;
  const payload = {
    latestReaction: reaction,
    updatedAt: getServerNowMs(),
  };
  const tasks: Promise<unknown>[] = [];
  if (rtdb) {
    tasks.push(
      update(ref(rtdb, `users/${hostId}/ludo_matches/${matchId}`), sanitizeForRtdb(payload)).catch(() => {})
    );
  }
  if (db) {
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
    hostId: hostUser.id,
    hostName: hostUser.name,
    playerCount: effectiveCount,
    wager: Number(wager) || 0,
    status: 'lobby',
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
    seatColor: seats[1]?.color || 'yellow',
    playerCount: effectiveCount,
    wager: Number(wager) || 0,
  });
  return matchId;
}

// ============================================================================
// Live Random Player Matchmaking Control ("الكنترول") — Separate from Friends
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
    matchedMatchId: '',
    matchedHostId: '',
    pairedWithId: '',
    pairedWithName: '',
    joinedAt: now,
    updatedAt: now,
  };

  const tasks: Promise<unknown>[] = [
    fetch('/api/ludo/queue/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry: entryPayload }),
    }).catch(() => {}),
  ];

  if (rtdb) {
    try {
      const rtdbRef = ref(rtdb, `app_config/ludo_waiting_queue/${user.id}`);
      onDisconnect(rtdbRef).remove().catch(() => {});
      tasks.push(set(rtdbRef, sanitizeForRtdb(entryPayload)).catch(() => {}));
    } catch {}
  }

  if (db) {
    tasks.push(
      setDoc(doc(db, 'ludo_matchmaking_queue', user.id), entryPayload).catch((err) => {
        handleFirestoreError(err, OperationType.WRITE, `ludo_matchmaking_queue/${user.id}`);
      })
    );
  }

  await Promise.allSettled(tasks);
}

export async function refreshLudoMatchmakingHeartbeat(userId: string): Promise<void> {
  if (!userId) return;
  const now = getServerNowMs();
  fetch('/api/ludo/queue/heartbeat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  }).catch(() => {});
  if (rtdb) {
    update(ref(rtdb, `app_config/ludo_waiting_queue/${userId}`), { updatedAt: now }).catch(() => {});
  }
  if (!db) return;
  const queueRef = doc(db, 'ludo_matchmaking_queue', userId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(queueRef);
      if (!snap.exists()) return;
      const data = snap.data() as any;
      if (data.status !== 'waiting') return;
      tx.set(queueRef, { updatedAt: now }, { merge: true });
    });
  } catch {}
}

export async function leaveLudoMatchmakingQueue(userId: string): Promise<void> {
  if (!userId) return;
  const now = getServerNowMs();
  const tasks: Promise<unknown>[] = [
    fetch('/api/ludo/queue/leave', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    }).catch(() => {}),
  ];
  if (rtdb) {
    tasks.push(remove(ref(rtdb, `app_config/ludo_waiting_queue/${userId}`)).catch(() => {}));
  }
  if (db) {
    tasks.push(
      setDoc(
        doc(db, 'ludo_matchmaking_queue', userId),
        {
          status: 'cancelled',
          updatedAt: now,
        },
        { merge: true }
      ).catch((err) => {
        handleFirestoreError(err, OperationType.UPDATE, `ludo_matchmaking_queue/${userId}`);
      })
    );
  }
  await Promise.allSettled(tasks);
}

export function subscribeToLudoMatchmakingQueue(
  onUpdate: (waitingList: LudoMatchmakingQueueEntry[], allEntries: LudoMatchmakingQueueEntry[]) => void
): () => void {
  const fsEntries = new Map<string, LudoMatchmakingQueueEntry>();
  const rtdbEntries = new Map<string, LudoMatchmakingQueueEntry>();
  const serverEntries = new Map<string, LudoMatchmakingQueueEntry>();

  const mapRawEntry = (id: string, data: any, now: number): LudoMatchmakingQueueEntry => ({
    id,
    userId: String(data?.userId || id),
    name: String(data?.name || data?.userName || 'لاعب'),
    avatar: data?.avatar || data?.userAvatar || '',
    role: data?.role || data?.userRole || 'member',
    vipBadge: data?.vipBadge || '',
    country: data?.country || 'مصر',
    countryFlag: data?.countryFlag || '🇪🇬',
    wager: Number(data?.wager ?? data?.betCoins) || 0,
    desiredPlayerCount: normalizePlayerCount(data?.desiredPlayerCount ?? data?.playerCount),
    status: (data?.status || 'cancelled') as LudoMatchmakingQueueEntry['status'],
    matchedMatchId: data?.matchedMatchId || data?.matchId || '',
    matchedHostId: data?.matchedHostId || data?.hostId || '',
    pairedWithId: data?.pairedWithId || data?.opponentId || '',
    pairedWithName: data?.pairedWithName || data?.opponentName || '',
    updatedAt: resolveTimestampMs(data?.updatedAt) ?? now,
  });

  const emitMerged = () => {
    const now = getServerNowMs();
    const merged = new Map<string, LudoMatchmakingQueueEntry>();
    [rtdbEntries, fsEntries, serverEntries].forEach((sourceMap) => {
      sourceMap.forEach((v, k) => {
        const prev = merged.get(k);
        if (!prev || (v.updatedAt || 0) >= (prev.updatedAt || 0) || v.status === 'matched') {
          merged.set(k, v);
        }
      });
    });
    const allEntries = Array.from(merged.values());
    const waitingList = allEntries
      .filter((e) => e.status === 'waiting' && now - (e.updatedAt || now) < 90000)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    onUpdate(waitingList, allEntries);
  };

  const applyServerEntries = (rawEntries: any[]) => {
    const now = getServerNowMs();
    serverEntries.clear();
    if (Array.isArray(rawEntries)) {
      rawEntries.forEach((raw: any) => {
        if (!raw?.userId) return;
        const uid = String(raw.userId);
        serverEntries.set(uid, mapRawEntry(uid, raw, now));
      });
    }
    emitMerged();
  };

  const fetchServerQueue = () => {
    fetch('/api/ludo/queue', { cache: 'no-store' })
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
        ref(rtdb, 'app_config/ludo_waiting_queue'),
        (snap) => {
          const val = snap.val();
          const now = getServerNowMs();
          rtdbEntries.clear();
          if (val && typeof val === 'object') {
            Object.entries(val).forEach(([id, raw]: [string, any]) => {
              if (!raw || typeof raw !== 'object') return;
              rtdbEntries.set(id, mapRawEntry(id, raw, now));
            });
          }
          emitMerged();
        },
        () => {}
      );
    } catch {}
  }

  let unsubFs: (() => void) | null = null;
  if (db) {
    try {
      const q = query(collection(db, 'ludo_matchmaking_queue'), limit(40));
      unsubFs = onSnapshot(
        q,
        (snap) => {
          try {
            const now = getServerNowMs();
            fsEntries.clear();
            snap.docs.forEach((d) => {
              fsEntries.set(d.id, mapRawEntry(d.id, d.data(), now));
            });
            emitMerged();
          } catch (cbErr) {
            handleFirestoreError(cbErr, OperationType.LIST, 'ludo_matchmaking_queue');
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'ludo_matchmaking_queue');
        }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'ludo_matchmaking_queue');
    }
  }
  return () => {
    unsubWsQueue();
    unsubReconnect();
    if (unsubRtdb) unsubRtdb();
    if (unsubFs) unsubFs();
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

  const buildCandidateMatchDoc = (oppData: any = opponentEntry): LudoMatchState => {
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
      const extraHuman = extraCandidates[i - 2];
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

    return {
      id: matchId,
      hostId,
      hostName: currentUser.name || 'لاعب',
      playerCount: targetCount,
      wager: 0,
      status: 'playing',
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

  // 1) Fast atomic server matchmaking via Express + WebSocket (supports both Guests & Google users)
  try {
    const initialMatch = buildCandidateMatchDoc(opponentEntry);
    const pairResp = await fetch('/api/ludo/queue/pair', {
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
        const resolvedMatch = (pairJson.match || initialMatch) as LudoMatchState;

        if (db && !pairJson.alreadyMatched) {
          setDoc(doc(db, 'users', resolvedHostId, 'ludo_matches', resolvedMatchId), resolvedMatch, {
            merge: true,
          }).catch(() => {});
          setDoc(
            doc(db, 'ludo_matchmaking_queue', opponentEntry.userId),
            {
              status: 'matched',
              matchedMatchId: resolvedMatchId,
              matchedHostId: resolvedHostId,
              pairedWithId: currentUser.id,
              pairedWithName: currentUser.name || 'لاعب',
              updatedAt: now,
            },
            { merge: true }
          ).catch(() => {});
          setDoc(
            doc(db, 'ludo_matchmaking_queue', currentUser.id),
            {
              status: 'matched',
              matchedMatchId: resolvedMatchId,
              matchedHostId: resolvedHostId,
              pairedWithId: opponentEntry.userId,
              pairedWithName: opponentEntry.name || 'منافس',
              updatedAt: now,
            },
            { merge: true }
          ).catch(() => {});
        }
        if (rtdb && !pairJson.alreadyMatched) {
          set(
            ref(rtdb, `users/${resolvedHostId}/ludo_matches/${resolvedMatchId}`),
            sanitizeForRtdb(resolvedMatch)
          ).catch(() => {});
        }

        return { hostId: resolvedHostId, matchId: resolvedMatchId };
      }
    }
  } catch {}

  if (!db) return null;

  const selfRef = doc(db, 'ludo_matchmaking_queue', currentUser.id);
  const oppRef = doc(db, 'ludo_matchmaking_queue', opponentEntry.userId);
  const matchRef = doc(db, 'users', hostId, 'ludo_matches', matchId);

  try {
    let createdMatchDoc: LudoMatchState | null = null;
    const pairedExtraIds: string[] = [];
    let pairedOpponentName = opponentEntry.name || 'منافس';

    const paired = await runTransaction(db, async (tx) => {
      const oppSnap = await tx.get(oppRef);
      if (!oppSnap.exists()) return false;
      const oppData = oppSnap.data() as any;
      if (oppData.status !== 'waiting') return false;
      if (now - (resolveTimestampMs(oppData.updatedAt) ?? now) > 90000) return false;

      const verifiedExtras: Array<{ ref: ReturnType<typeof doc>; entry: LudoMatchmakingQueueEntry; data: any }> = [];
      for (const extra of extraCandidates) {
        const extraRef = doc(db!, 'ludo_matchmaking_queue', extra.userId);
        const extraSnap = await tx.get(extraRef);
        if (extraSnap.exists()) {
          const extraData = extraSnap.data() as any;
          if (extraData.status === 'waiting' && now - (resolveTimestampMs(extraData.updatedAt) ?? now) <= 90000) {
            verifiedExtras.push({ ref: extraRef, entry: extra, data: extraData });
            pairedExtraIds.push(extra.userId);
          }
        }
      }

      const matchDoc = buildCandidateMatchDoc(oppData);
      if (verifiedExtras.length > 0 && matchDoc.seats.length > 2) {
        for (let i = 2; i < seatColors.length; i++) {
          const extraHuman = verifiedExtras[i - 2];
          if (extraHuman) {
            matchDoc.seats[i] = {
              color: seatColors[i],
              playerType: 'human',
              userId: extraHuman.entry.userId,
              name: String(extraHuman.data.name || extraHuman.entry.name || `منافس ${i}`),
              avatar: String(extraHuman.data.avatar || extraHuman.entry.avatar || ''),
              role: extraHuman.data.role || extraHuman.entry.role || 'member',
              vipBadge: extraHuman.data.vipBadge || extraHuman.entry.vipBadge || '',
              country: extraHuman.data.country || extraHuman.entry.country || 'مصر',
              countryFlag: extraHuman.data.countryFlag || extraHuman.entry.countryFlag || '🇪🇬',
              joined: true,
            };
          }
        }
      }
      pairedOpponentName = matchDoc.seats[1].name;
      createdMatchDoc = matchDoc;

      tx.set(matchRef, matchDoc);
      tx.set(
        oppRef,
        {
          status: 'matched',
          matchedMatchId: matchId,
          matchedHostId: hostId,
          pairedWithId: currentUser.id,
          pairedWithName: currentUser.name || 'لاعب',
          updatedAt: now,
        },
        { merge: true }
      );
      for (const extraHuman of verifiedExtras) {
        tx.set(
          extraHuman.ref,
          {
            status: 'matched',
            matchedMatchId: matchId,
            matchedHostId: hostId,
            pairedWithId: currentUser.id,
            pairedWithName: currentUser.name || 'لاعب',
            updatedAt: now,
          },
          { merge: true }
        );
      }
      tx.set(
        selfRef,
        {
          id: currentUser.id,
          userId: currentUser.id,
          name: currentUser.name || 'لاعب',
          avatar: currentUser.avatar || '',
          role: currentUser.role || 'member',
          vipBadge: currentUser.vipBadge || '',
          country: currentUser.country || 'مصر',
          countryFlag: currentUser.countryFlag || '🇪🇬',
          status: 'matched',
          matchedMatchId: matchId,
          matchedHostId: hostId,
          pairedWithId: opponentEntry.userId,
          pairedWithName: matchDoc.seats[1].name,
          updatedAt: now,
        },
        { merge: true }
      );
      return true;
    });

    if (paired && createdMatchDoc) {
      fetch('/api/ludo/matches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ match: createdMatchDoc }),
      }).catch(() => {});

      if (rtdb) {
        await set(
          ref(rtdb, `users/${hostId}/ludo_matches/${matchId}`),
          sanitizeForRtdb(createdMatchDoc)
        ).catch(() => {});

        const matchedPatchForOpp = {
          status: 'matched',
          matchedMatchId: matchId,
          matchedHostId: hostId,
          pairedWithId: currentUser.id,
          pairedWithName: currentUser.name || 'لاعب',
          updatedAt: now,
        };
        update(ref(rtdb, `app_config/ludo_waiting_queue/${opponentEntry.userId}`), matchedPatchForOpp).catch(() => {});
        pairedExtraIds.forEach((eid) => {
          update(ref(rtdb!, `app_config/ludo_waiting_queue/${eid}`), matchedPatchForOpp).catch(() => {});
        });
        update(ref(rtdb, `app_config/ludo_waiting_queue/${currentUser.id}`), {
          status: 'matched',
          matchedMatchId: matchId,
          matchedHostId: hostId,
          pairedWithId: opponentEntry.userId,
          pairedWithName: pairedOpponentName,
          updatedAt: now,
        }).catch(() => {});
      }
    }

    return paired ? { hostId, matchId } : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `ludo_matchmaking_queue/pair/${matchId}`);
    return null;
  }
}
