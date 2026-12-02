import { useEffect, useRef } from 'react';
import {
  subscribeToGameMatch,
  subscribeToIncomingGameChallenges,
  subscribeToLeaderboardUsers,
} from './gamesService';
import { GameChallengeInvite, TicTacToeMatchState } from './types';
import { User } from '../../types/chat';

export function useLeaderboardUsers(onLeaderboard: (leaders: User[]) => void): void {
  const cbRef = useRef(onLeaderboard);
  cbRef.current = onLeaderboard;

  useEffect(() => {
    const unsubscribe = subscribeToLeaderboardUsers((users) => {
      cbRef.current(users);
    });
    return () => {
      unsubscribe();
    };
  }, []);
}

export function useGameMatchSubscription(
  matchId: string | null | undefined,
  onMatch: (match: TicTacToeMatchState | null) => void
): void {
  const cbRef = useRef(onMatch);
  cbRef.current = onMatch;

  useEffect(() => {
    if (!matchId) return;
    const unsubscribe = subscribeToGameMatch(matchId, (match) => {
      cbRef.current(match);
    });
    return () => {
      unsubscribe();
    };
  }, [matchId]);
}

export function useIncomingGameChallenges(
  userId: string | undefined,
  enabled: boolean,
  onChallenges: (challenges: GameChallengeInvite[]) => void
): void {
  const cbRef = useRef(onChallenges);
  cbRef.current = onChallenges;

  useEffect(() => {
    if (!userId || !enabled) return;
    const unsubscribe = subscribeToIncomingGameChallenges(userId, (challenges) => {
      cbRef.current(challenges);
    });
    return () => {
      unsubscribe();
    };
  }, [userId, enabled]);
}
