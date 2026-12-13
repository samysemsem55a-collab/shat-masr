import { useEffect, useRef } from 'react';
import {
  subscribeToHostStartedLudoRooms,
  subscribeToIncomingLudoInvites,
  subscribeToLudoAccepts,
  subscribeToLudoMatch,
  subscribeToLudoMatchmakingQueue,
  subscribeToLudoRoomById,
  subscribeToStartedRandomLudoRooms,
} from './ludoService';
import {
  ActiveLudoRef,
  LudoAcceptNotice,
  LudoInvite,
  LudoMatchmakingQueueEntry,
  LudoMatchState,
} from './types';

export function useLudoMatchSubscription(
  hostId: string | undefined,
  matchId: string | undefined,
  onMatch: (match: LudoMatchState | null) => void,
  reconcileEpoch: number = 0
): void {
  const onMatchRef = useRef(onMatch);
  onMatchRef.current = onMatch;

  useEffect(() => {
    if (!hostId || !matchId) return;
    const unsubscribe = subscribeToLudoMatch(hostId, matchId, (match) => {
      onMatchRef.current(match);
    });
    return () => {
      unsubscribe();
    };
  }, [hostId, matchId, reconcileEpoch]);
}

export function useIncomingLudoInvites(
  userId: string | undefined,
  enabled: boolean,
  onInvites: (invites: LudoInvite[]) => void,
  reconcileEpoch: number = 0
): void {
  const onInvitesRef = useRef(onInvites);
  onInvitesRef.current = onInvites;

  useEffect(() => {
    if (!userId || !enabled) return;
    const unsubscribe = subscribeToIncomingLudoInvites(userId, (invites) => {
      onInvitesRef.current(invites);
    });
    return () => {
      unsubscribe();
    };
  }, [userId, enabled, reconcileEpoch]);
}

export function useLudoAccepts(
  hostId: string | undefined,
  enabled: boolean,
  onAccepts: (accepts: LudoAcceptNotice[]) => void,
  reconcileEpoch: number = 0
): void {
  const onAcceptsRef = useRef(onAccepts);
  onAcceptsRef.current = onAccepts;

  useEffect(() => {
    if (!hostId || !enabled) return;
    const unsubscribe = subscribeToLudoAccepts(hostId, (accepts) => {
      onAcceptsRef.current(accepts);
    });
    return () => {
      unsubscribe();
    };
  }, [hostId, enabled, reconcileEpoch]);
}

export function useHostStartedLudoRooms(
  hostUserId: string | undefined,
  enabled: boolean,
  onRoomStarted: (room: LudoMatchState) => void,
  reconcileEpoch: number = 0
): void {
  const cbRef = useRef(onRoomStarted);
  cbRef.current = onRoomStarted;

  useEffect(() => {
    if (!hostUserId || !enabled) return;
    const unsubscribe = subscribeToHostStartedLudoRooms(hostUserId, (room) => {
      cbRef.current(room);
    });
    return () => {
      unsubscribe();
    };
  }, [hostUserId, enabled, reconcileEpoch]);
}

export function useWatchedLudoRooms(
  rooms: ActiveLudoRef[],
  onRoomStarted: (room: LudoMatchState) => void,
  reconcileEpoch: number = 0
): void {
  const cbRef = useRef(onRoomStarted);
  cbRef.current = onRoomStarted;
  const firedIdsRef = useRef<Set<string>>(new Set());

  const roomsKey = rooms.map((r) => `${r.hostId}:${r.matchId}`).join('|');

  useEffect(() => {
    if (!rooms.length) return;
    const unsubs = rooms.map((refItem) =>
      subscribeToLudoRoomById(refItem.matchId, (room) => {
        if (!room || (room.status !== 'started' && room.status !== 'playing')) return;
        if (firedIdsRef.current.has(room.id)) return;
        firedIdsRef.current.add(room.id);
        cbRef.current(room);
      })
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [roomsKey, reconcileEpoch]);
}

export function useStartedRandomLudoRooms(
  userId: string | undefined,
  enabled: boolean,
  sinceMs: number,
  onRoomMatched: (room: LudoMatchState) => void,
  reconcileEpoch: number = 0
): void {
  const cbRef = useRef(onRoomMatched);
  cbRef.current = onRoomMatched;

  useEffect(() => {
    if (!userId || !enabled) return;
    const unsubscribe = subscribeToStartedRandomLudoRooms(userId, sinceMs, (room) => {
      cbRef.current(room);
    });
    return () => {
      unsubscribe();
    };
  }, [userId, enabled, sinceMs, reconcileEpoch]);
}

export function useLudoMatchmakingQueue(
  enabled: boolean,
  onQueueUpdate: (waitingList: LudoMatchmakingQueueEntry[], allEntries: LudoMatchmakingQueueEntry[]) => void,
  reconcileEpoch: number = 0
): void {
  const cbRef = useRef(onQueueUpdate);
  cbRef.current = onQueueUpdate;

  useEffect(() => {
    if (!enabled) return;
    const unsubscribe = subscribeToLudoMatchmakingQueue((waitingList, allEntries) => {
      cbRef.current(waitingList, allEntries);
    });
    return () => {
      unsubscribe();
    };
  }, [enabled, reconcileEpoch]);
}
