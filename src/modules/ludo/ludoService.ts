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
import { db, handleFirestoreError, OperationType } from '../../services/firebase';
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

export async function createLudoMatch(match: LudoMatchState): Promise<void> {
  if (!db || !match?.id || !match?.hostId) return;
  try {
    await setDoc(
      doc(db, 'users', match.hostId, 'ludo_matches', match.id),
      {
        ...match,
        createdAt: match.createdAt || getServerNowMs(),
        updatedAt: getServerNowMs(),
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${match.hostId}/ludo_matches/${match.id}`);
  }
}

export async function updateLudoMatch(
  hostId: string,
  matchId: string,
  patch: Partial<LudoMatchState>
): Promise<void> {
  if (!db || !hostId || !matchId) return;
  try {
    await setDoc(
      doc(db, 'users', hostId, 'ludo_matches', matchId),
      {
        ...patch,
        updatedAt: getServerNowMs(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${hostId}/ludo_matches/${matchId}`);
  }
}

export function subscribeToLudoMatch(
  hostId: string,
  matchId: string,
  onMatch: (match: LudoMatchState | null) => void
): () => void {
  if (!db || !hostId || !matchId) return () => {};
  let unsub: (() => void) | null = null;
  try {
    unsub = onSnapshot(
      doc(db, 'users', hostId, 'ludo_matches', matchId),
      (snap) => {
        try {
          if (!snap.exists()) {
            onMatch(null);
            return;
          }
          const data = snap.data() as any;
          onMatch({
            id: snap.id,
            hostId: String(data.hostId || hostId),
            hostName: String(data.hostName || 'لاعب'),
            playerCount: normalizePlayerCount(data.playerCount),
            wager: Number(data.wager) || 0,
            status: (data.status || 'lobby') as LudoMatchState['status'],
            matchSource: data.matchSource || undefined,
            seats: Array.isArray(data.seats) ? data.seats : [],
            tokens: data.tokens && typeof data.tokens === 'object'
              ? data.tokens
              : createInitialTokens(),
            turnIndex: Number(data.turnIndex) || 0,
            diceValue: typeof data.diceValue === 'number' ? data.diceValue : null,
            phase: data.phase === 'move' ? 'move' : 'roll',
            consecutiveSixes: Number(data.consecutiveSixes) || 0,
            golden7Used: Boolean(data.golden7Used),
            lastActionText: data.lastActionText || '',
            winnerColor: data.winnerColor || null,
            winnerName: data.winnerName || '',
            finishOrder: Array.isArray(data.finishOrder) ? (data.finishOrder as LudoColor[]) : [],
            coinsAwarded: Boolean(data.coinsAwarded),
            coinsAwardedAmount: typeof data.coinsAwardedAmount === 'number' ? data.coinsAwardedAmount : undefined,
            latestReaction: data.latestReaction || null,
            createdAt: resolveTimestampMs(data.createdAt) ?? Date.now(),
            updatedAt: resolveTimestampMs(data.updatedAt) ?? Date.now(),
          });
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
  return () => {
    if (unsub) unsub();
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
  if (!db || !matchId || !hostUser?.id || !targetUserId) return;
  const now = getServerNowMs();
  try {
    realtimeSocket.sendLudoInvite(targetUserId, {
      id: matchId,
      matchId,
      hostId: hostUser.id,
      hostName: hostUser.name || 'عضو شات مصر',
      hostAvatar: hostUser.avatar || '',
      targetId: targetUserId,
      seatColor: seatColor || 'yellow',
      playerCount,
      wager: Number(wager) || 0,
      status: 'pending',
      createdAt: now,
    });
  } catch {}
  try {
    await setDoc(doc(db, 'users', targetUserId, 'ludo_invites', matchId), {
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
      status: 'pending',
      createdAtMs: now,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${targetUserId}/ludo_invites/${matchId}`);
  }
}

export function subscribeToIncomingLudoInvites(
  userId: string,
  onInvites: (invites: LudoInvite[]) => void
): () => void {
  if (!db || !userId) return () => {};
  let unsub: (() => void) | null = null;
  try {
    const q = query(
      collection(db, 'users', userId, 'ludo_invites'),
      where('status', '==', 'pending')
    );
    unsub = onSnapshot(
      q,
      (snap) => {
        try {
          const now = getServerNowMs();
          const list: LudoInvite[] = snap.docs
            .map((d) => {
              const data = d.data() as any;
              return {
                id: data.id || d.id,
                matchId: String(data.matchId || d.id),
                hostId: String(data.hostId || ''),
                hostName: String(data.hostName || 'عضو شات مصر'),
                hostAvatar: data.hostAvatar || '',
                targetId: String(data.targetId || data.receiverId || data.toId || userId),
                seatColor: (data.seatColor || 'yellow') as LudoColor,
                playerCount: normalizePlayerCount(data.playerCount),
                wager: Number(data.wager) || 0,
                status: (data.status || 'pending') as LudoInvite['status'],
                createdAt: resolveTimestampMs(data.createdAt ?? data.createdAtMs) ?? now,
              };
            })
            .filter((inv) => now - (inv.createdAt || now) < 600000)
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          onInvites(list);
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
  return () => {
    if (unsub) unsub();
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
  if (!db || !userId || !hostId || !matchId) return;
  const now = getServerNowMs();
  try {
    const inviteRef = doc(db, 'users', userId, 'ludo_invites', matchId);
    if (status !== 'accepted') {
      await setDoc(inviteRef, { status, updatedAt: now }, { merge: true });
      return;
    }

    const matchRef = doc(db, 'users', hostId, 'ludo_matches', matchId);
    const acceptRef = doc(db, 'users', hostId, 'ludo_accepts', matchId);

    try {
      realtimeSocket.sendLudoAccept(hostId, {
        id: matchId,
        matchId,
        hostId,
        acceptorId: acceptorUser.id,
        acceptorName: acceptorUser.name || 'لاعب',
        acceptorAvatar: acceptorUser.avatar || '',
        status: 'unread',
        createdAt: now,
      });
    } catch {}

    const [, snap] = await Promise.all([
      setDoc(inviteRef, { status: 'accepted', updatedAt: now }, { merge: true }),
      getDoc(matchRef),
    ]);

    const writes: Promise<unknown>[] = [
      setDoc(acceptRef, {
        id: matchId,
        matchId,
        hostId,
        acceptorId: acceptorUser.id,
        acceptorName: acceptorUser.name || 'لاعب',
        acceptorAvatar: acceptorUser.avatar || '',
        inviteStatus: 'accepted',
        status: 'unread',
        createdAtMs: now,
      }),
    ];

    if (snap.exists()) {
      const data = snap.data() as LudoMatchState;
      const seats = Array.isArray(data.seats) ? [...data.seats] : [];
      let updated = false;
      const nextSeats = seats.map((s) => {
        if (s.userId === acceptorUser.id) {
          updated = true;
          return {
            ...s,
            playerType: 'human' as const,
            name: acceptorUser.name,
            avatar: acceptorUser.avatar || '',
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
        const openIdx = nextSeats.findIndex((s) => !s.joined || s.playerType === 'empty' || s.playerType === 'bot');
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
      if (updated) {
        const allHumansReady = nextSeats.every((s) => s.playerType === 'bot' || s.joined);
        writes.push(
          setDoc(
            matchRef,
            {
              seats: nextSeats,
              status: data.status === 'lobby' && allHumansReady ? 'playing' : data.status,
              lastActionText: `انضم ${acceptorUser.name} إلى طاولة اللودو 🎲`,
              updatedAt: now,
            },
            { merge: true }
          )
        );
      }
    }

    await Promise.all(writes);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${hostId}/ludo_matches/${matchId}`);
  }
}

export function subscribeToLudoAccepts(
  hostId: string,
  onAccepts: (accepts: LudoAcceptNotice[]) => void
): () => void {
  if (!db || !hostId) return () => {};
  let unsub: (() => void) | null = null;
  try {
    const q = query(
      collection(db, 'users', hostId, 'ludo_accepts'),
      where('status', '==', 'unread')
    );
    unsub = onSnapshot(
      q,
      (snap) => {
        try {
          const now = getServerNowMs();
          const list: LudoAcceptNotice[] = snap.docs
            .filter((d) => {
              const data = d.data() as any;
              return data.inviteStatus === 'accepted';
            })
            .map((d) => {
              const data = d.data() as any;
              return {
                id: data.id || d.id,
                matchId: String(data.matchId || d.id),
                hostId: String(data.hostId || hostId),
                acceptorId: String(data.acceptorId || ''),
                acceptorName: String(data.acceptorName || 'لاعب'),
                acceptorAvatar: data.acceptorAvatar || '',
                status: (data.status || 'unread') as LudoAcceptNotice['status'],
                createdAt: resolveTimestampMs(data.createdAtMs ?? data.createdAt) ?? now,
              };
            })
            .filter((a) => now - (a.createdAt || now) < 180000)
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          onAccepts(list);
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
  return () => {
    if (unsub) unsub();
  };
}

export async function markLudoAcceptSeen(hostId: string, matchId: string): Promise<void> {
  if (!db || !hostId || !matchId) return;
  try {
    await setDoc(
      doc(db, 'users', hostId, 'ludo_accepts', matchId),
      { status: 'seen', seenAtMs: getServerNowMs() },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${hostId}/ludo_accepts/${matchId}`);
  }
}

export async function sendLudoReaction(
  hostId: string,
  matchId: string,
  reaction: LudoReaction
): Promise<void> {
  if (!db || !hostId || !matchId) return;
  try {
    await setDoc(
      doc(db, 'users', hostId, 'ludo_matches', matchId),
      {
        latestReaction: reaction,
        updatedAt: getServerNowMs(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${hostId}/ludo_matches/${matchId}`);
  }
}

export async function createAndSendPendingLudoInvite(params: {
  hostUser: User;
  targetUser: User;
  playerCount?: LudoPlayerCount;
  wager?: number;
}): Promise<string> {
  const { hostUser, targetUser, playerCount = 2, wager = 0 } = params;
  if (!db || !hostUser?.id || !targetUser?.id) return '';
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
  if (!db || !user?.id) return;
  const now = getServerNowMs();
  const normalizedCount = normalizePlayerCount(desiredPlayerCount);
  try {
    await setDoc(doc(db, 'ludo_matchmaking_queue', user.id), {
      id: user.id,
      userId: user.id,
      name: user.name || 'عضو شات مصر',
      avatar: user.avatar || '',
      role: user.role || 'member',
      vipBadge: user.vipBadge || '',
      country: user.country || 'مصر',
      countryFlag: user.countryFlag || '🇪🇬',
      wager: Number(wager) || 0,
      desiredPlayerCount: normalizedCount,
      status: 'waiting',
      matchedMatchId: '',
      matchedHostId: '',
      pairedWithId: '',
      pairedWithName: '',
      updatedAt: now,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `ludo_matchmaking_queue/${user.id}`);
  }
}

export async function leaveLudoMatchmakingQueue(userId: string): Promise<void> {
  if (!db || !userId) return;
  try {
    await setDoc(
      doc(db, 'ludo_matchmaking_queue', userId),
      {
        status: 'cancelled',
        updatedAt: getServerNowMs(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `ludo_matchmaking_queue/${userId}`);
  }
}

export function subscribeToLudoMatchmakingQueue(
  onUpdate: (waitingList: LudoMatchmakingQueueEntry[], allEntries: LudoMatchmakingQueueEntry[]) => void
): () => void {
  if (!db) return () => {};
  let unsub: (() => void) | null = null;
  try {
    const q = query(collection(db, 'ludo_matchmaking_queue'), limit(40));
    unsub = onSnapshot(
      q,
      (snap) => {
        try {
          const now = getServerNowMs();
          const allEntries: LudoMatchmakingQueueEntry[] = snap.docs.map((d) => {
            const data = d.data() as any;
            return {
              id: d.id,
              userId: String(data.userId || d.id),
              name: String(data.name || 'لاعب'),
              avatar: data.avatar || '',
              role: data.role || 'member',
              vipBadge: data.vipBadge || '',
              country: data.country || 'مصر',
              countryFlag: data.countryFlag || '🇪🇬',
              wager: Number(data.wager) || 0,
              desiredPlayerCount: normalizePlayerCount(data.desiredPlayerCount),
              status: (data.status || 'cancelled') as LudoMatchmakingQueueEntry['status'],
              matchedMatchId: data.matchedMatchId || '',
              matchedHostId: data.matchedHostId || '',
              pairedWithId: data.pairedWithId || '',
              pairedWithName: data.pairedWithName || '',
              updatedAt: resolveTimestampMs(data.updatedAt) ?? now,
            };
          });
          const waitingList = allEntries
            .filter((e) => e.status === 'waiting' && now - (e.updatedAt || now) < 180000)
            .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          onUpdate(waitingList, allEntries);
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
  return () => {
    if (unsub) unsub();
  };
}

export async function tryPairWithWaitingLudoPlayer(
  currentUser: User,
  opponentEntry: LudoMatchmakingQueueEntry,
  desiredPlayerCount?: LudoPlayerCount,
  extraWaitingOpponents: LudoMatchmakingQueueEntry[] = []
): Promise<{ hostId: string; matchId: string } | null> {
  if (!db || !currentUser?.id || !opponentEntry?.userId || currentUser.id === opponentEntry.userId) {
    return null;
  }
  const now = getServerNowMs();
  const matchId = `ludo_ctrl_${now}_${Math.random().toString(36).slice(2, 6)}`;
  const hostId = currentUser.id;
  const selfRef = doc(db, 'ludo_matchmaking_queue', currentUser.id);
  const oppRef = doc(db, 'ludo_matchmaking_queue', opponentEntry.userId);
  const matchRef = doc(db, 'users', hostId, 'ludo_matches', matchId);
  const targetCount = normalizePlayerCount(
    desiredPlayerCount || opponentEntry.desiredPlayerCount || 2
  );
  const seatColors = getSeatColorsForCount(targetCount);
  const extraNeeded = Math.max(0, seatColors.length - 2);
  const extraCandidates = extraWaitingOpponents
    .filter((e) => e?.userId && e.userId !== currentUser.id && e.userId !== opponentEntry.userId && e.status === 'waiting')
    .slice(0, extraNeeded);

  try {
    const paired = await runTransaction(db, async (tx) => {
      const oppSnap = await tx.get(oppRef);
      if (!oppSnap.exists()) return false;
      const oppData = oppSnap.data() as any;
      if (oppData.status !== 'waiting') return false;
      if (now - (resolveTimestampMs(oppData.updatedAt) ?? now) > 180000) return false;

      const verifiedExtras: Array<{ ref: ReturnType<typeof doc>; entry: LudoMatchmakingQueueEntry; data: any }> = [];
      for (const extra of extraCandidates) {
        const extraRef = doc(db!, 'ludo_matchmaking_queue', extra.userId);
        const extraSnap = await tx.get(extraRef);
        if (extraSnap.exists()) {
          const extraData = extraSnap.data() as any;
          if (extraData.status === 'waiting' && now - (resolveTimestampMs(extraData.updatedAt) ?? now) <= 180000) {
            verifiedExtras.push({ ref: extraRef, entry: extra, data: extraData });
          }
        }
      }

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
          name: String(oppData.name || opponentEntry.name || 'منافس'),
          avatar: String(oppData.avatar || opponentEntry.avatar || ''),
          role: oppData.role || opponentEntry.role || 'member',
          vipBadge: oppData.vipBadge || opponentEntry.vipBadge || '',
          country: oppData.country || opponentEntry.country || 'مصر',
          countryFlag: oppData.countryFlag || opponentEntry.countryFlag || '🇪🇬',
          joined: true,
        },
      ];

      for (let i = 2; i < seatColors.length; i++) {
        const color = seatColors[i];
        const extraHuman = verifiedExtras[i - 2];
        if (extraHuman) {
          seats.push({
            color,
            playerType: 'human',
            userId: extraHuman.entry.userId,
            name: String(extraHuman.data.name || extraHuman.entry.name || `منافس ${i}`),
            avatar: String(extraHuman.data.avatar || extraHuman.entry.avatar || ''),
            role: extraHuman.data.role || extraHuman.entry.role || 'member',
            vipBadge: extraHuman.data.vipBadge || extraHuman.entry.vipBadge || '',
            country: extraHuman.data.country || extraHuman.entry.country || 'مصر',
            countryFlag: extraHuman.data.countryFlag || extraHuman.entry.countryFlag || '🇪🇬',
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

      const matchDoc: LudoMatchState = {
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
          pairedWithName: seats[1].name,
          updatedAt: now,
        },
        { merge: true }
      );
      return true;
    });

    return paired ? { hostId, matchId } : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `ludo_matchmaking_queue/pair/${matchId}`);
    return null;
  }
}
