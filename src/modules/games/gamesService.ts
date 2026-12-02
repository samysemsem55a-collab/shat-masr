import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  subscribeSharedRtdbPresence,
} from '../../services/firebase';
import { User } from '../../types/chat';
import {
  getServerNowMs,
  PRESENCE_OFFLINE_TIMEOUT_MS,
  resolveTimestampMs,
} from '../../utils/presenceStatus';
import { GameChallengeInvite, TicTacToeMatchState } from './types';

export function subscribeToLeaderboardUsers(
  onLeaderboard: (leaders: User[]) => void
): () => void {
  const scoreFor = (u: User) =>
    (Number(u.ratingPoints) || 0) +
    Math.floor((Number(u.coins) || 0) / 25) +
    (Number(u.giftsReceivedCount) || 0) * 15;

  const userMap = new Map<string, User>();
  const rtdbOnlineSet = new Set<string>();
  const emitSorted = () => {
    const list = Array.from(userMap.values())
      .filter((u) => u && u.id && !u.isBanned && u.id !== 'system_bot')
      .map((u) => ({
        ...u,
        isOnline: rtdbOnlineSet.has(u.id),
        status: (rtdbOnlineSet.has(u.id) ? (u.status === 'offline' ? 'online' : u.status) : 'offline') as User['status'],
      }))
      .sort((a, b) => scoreFor(b) - scoreFor(a))
      .slice(0, 15);
    onLeaderboard(list);
  };

  let unsubUsers: (() => void) | null = null;

  if (db) {
    try {
      unsubUsers = onSnapshot(
        query(collection(db, 'users'), limit(50)),
        (snap) => {
          snap.docs.forEach((docSnap) => {
            const d = docSnap.data();
            userMap.set(docSnap.id, {
              ...userMap.get(docSnap.id),
              id: docSnap.id,
              name: d.name || 'عضو',
              username: d.username || 'user',
              avatar: d.avatar || '',
              countryFlag: d.countryFlag || '🇪🇬',
              country: d.country || 'مصر',
              role: d.role || 'member',
              vipBadge: d.vipBadge || '',
              coins: Number(d.coins) || 0,
              ratingPoints: Number(d.ratingPoints) || 0,
              giftsReceivedCount: Number(d.giftsReceivedCount) || 0,
              level: Number(d.level) || 1,
              isBanned: Boolean(d.isBanned),
              status: d.status || 'online',
            } as User);
          });
          emitSorted();
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'users/leaderboard');
        }
      );
    } catch (e) {
      console.warn('Leaderboard subscription setup notice:', e);
    }
  }

  const unsubPresence = subscribeSharedRtdbPresence((val) => {
    const now = getServerNowMs();
    rtdbOnlineSet.clear();
    if (val && typeof val === 'object') {
      Object.entries(val).forEach(([uid, uData]: [string, any]) => {
        if (!uData || typeof uData !== 'object') return;
        const seen = resolveTimestampMs(uData.lastSeen ?? uData.lastSeenMs) || 0;
        if (uData.isOnline === true && uData.status !== 'offline' && seen > 0 && now - seen <= PRESENCE_OFFLINE_TIMEOUT_MS) {
          rtdbOnlineSet.add(uid);
        }
      });
    }
    emitSorted();
  });

  return () => {
    if (unsubUsers) unsubUsers();
    unsubPresence();
  };
}

export async function sendGameChallengeInvite(params: {
  matchId: string;
  fromUser: User;
  targetUserId: string;
  wager: number;
  gameType?: 'tictactoe';
}): Promise<void> {
  const { matchId, fromUser, targetUserId, wager, gameType = 'tictactoe' } = params;
  if (!matchId || !fromUser?.id || !targetUserId) return;
  const now = getServerNowMs();

  if (db) {
    try {
      await setDoc(doc(db, 'tic_tac_toe_matches', matchId), {
        id: matchId,
        playerXId: fromUser.id,
        playerXName: fromUser.name || 'عضو شات مصر',
        playerXAvatar: fromUser.avatar || '',
        playerOId: targetUserId,
        playerOName: '',
        playerOAvatar: '',
        board: Array(9).fill(null),
        turn: 'X',
        wager: Number(wager) || 0,
        status: 'pending',
        rematchSeq: 0,
        createdAt: now,
        updatedAt: now,
      });

      await setDoc(doc(db, 'users', targetUserId, 'game_challenges', matchId), {
        id: matchId,
        matchId,
        gameType,
        fromId: fromUser.id,
        fromName: fromUser.name || 'عضو شات مصر',
        fromAvatar: fromUser.avatar || '',
        targetId: targetUserId,
        wager: Number(wager) || 0,
        status: 'pending',
        createdAtMs: now,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `game_challenges/${matchId}`);
    }
  }
}

export function subscribeToIncomingGameChallenges(
  userId: string,
  onChallenges: (challenges: GameChallengeInvite[]) => void
): () => void {
  if (!userId || !db) return () => {};
  let unsubFirestoreChallenges: (() => void) | null = null;
  try {
    const q = query(
      collection(db, 'users', userId, 'game_challenges'),
      where('status', '==', 'pending')
    );
    unsubFirestoreChallenges = onSnapshot(
      q,
      (snap) => {
        const now = Date.now();
        const list: GameChallengeInvite[] = snap.docs
          .map((d) => {
            const data = d.data() as any;
            return {
              id: data.id || d.id,
              matchId: String(data.matchId || d.id),
              gameType: (data.gameType || 'tictactoe') as 'tictactoe',
              fromId: String(data.fromId || ''),
              fromName: String(data.fromName || 'عضو شات مصر'),
              fromAvatar: data.fromAvatar || '',
              targetId: String(data.targetId || userId),
              wager: Number(data.wager) || 0,
              status: (data.status || 'pending') as GameChallengeInvite['status'],
              createdAt: resolveTimestampMs(data.createdAt) ?? (Number(data.createdAtMs) || now),
            };
          })
          .filter((c) => now - (c.createdAt || now) < 600000)
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        onChallenges(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${userId}/game_challenges`);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${userId}/game_challenges`);
  }
  return () => {
    if (unsubFirestoreChallenges) unsubFirestoreChallenges();
  };
}

export async function respondToGameChallenge(params: {
  userId: string;
  matchId: string;
  acceptorUser: User;
  status: 'accepted' | 'declined';
}): Promise<void> {
  const { userId, matchId, acceptorUser, status } = params;
  if (!userId || !matchId || !db) return;
  try {
    await setDoc(
      doc(db, 'users', userId, 'game_challenges', matchId),
      { status, updatedAt: Date.now() },
      { merge: true }
    );
    await setDoc(
      doc(db, 'tic_tac_toe_matches', matchId),
      {
        status: status === 'accepted' ? 'active' : 'declined',
        playerOName: acceptorUser.name || 'منافس',
        playerOAvatar: acceptorUser.avatar || '',
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tic_tac_toe_matches/${matchId}`);
  }
}

export function subscribeToGameMatch(
  matchId: string,
  onMatch: (match: TicTacToeMatchState | null) => void
): () => void {
  if (!matchId || !db) return () => {};
  let unsubFirestoreMatch: (() => void) | null = null;
  try {
    unsubFirestoreMatch = onSnapshot(
      doc(db, 'tic_tac_toe_matches', matchId),
      (snap) => {
        if (!snap.exists()) {
          onMatch(null);
          return;
        }
        const data = snap.data() as any;
        onMatch({
          id: snap.id,
          playerXId: String(data.playerXId || ''),
          playerXName: String(data.playerXName || 'منافس'),
          playerXAvatar: data.playerXAvatar || '',
          playerOId: String(data.playerOId || ''),
          playerOName: data.playerOName || '',
          playerOAvatar: data.playerOAvatar || '',
          board: Array.isArray(data.board) && data.board.length === 9 ? data.board : Array(9).fill(null),
          turn: data.turn === 'O' ? 'O' : 'X',
          wager: Number(data.wager) || 0,
          status: (data.status || 'pending') as TicTacToeMatchState['status'],
          rematchSeq: Number(data.rematchSeq) || 0,
          forfeitedBy: data.forfeitedBy || undefined,
          createdAt: resolveTimestampMs(data.createdAt) ?? Date.now(),
          updatedAt: resolveTimestampMs(data.updatedAt) ?? Date.now(),
        });
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `tic_tac_toe_matches/${matchId}`);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `tic_tac_toe_matches/${matchId}`);
  }
  return () => {
    if (unsubFirestoreMatch) unsubFirestoreMatch();
  };
}

export async function updateGameMatchState(
  matchId: string,
  patch: Partial<TicTacToeMatchState>
): Promise<void> {
  if (!matchId || !db) return;
  try {
    await setDoc(
      doc(db, 'tic_tac_toe_matches', matchId),
      {
        ...patch,
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tic_tac_toe_matches/${matchId}`);
  }
}
