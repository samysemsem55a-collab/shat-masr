import { useEffect, useRef } from 'react';
import {
  subscribeToIncomingLudoInvites,
  subscribeToLudoAccepts,
  subscribeToLudoMatch,
  subscribeToLudoMatchmakingQueue,
} from './ludoService';
import {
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
