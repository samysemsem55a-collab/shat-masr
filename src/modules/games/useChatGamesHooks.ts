import { useEffect, useRef } from 'react';
import {
  ChatGameSessionState,
  subscribeToChatGame,
} from './chatGamesService';

export function useChatGameSubscription(
  scopeId: string | null | undefined,
  enabled: boolean,
  onState: (state: ChatGameSessionState | null) => void
): void {
  const cbRef = useRef(onState);
  cbRef.current = onState;

  useEffect(() => {
    if (!scopeId || !enabled) return;
    const unsubscribe = subscribeToChatGame(scopeId, (state) => {
      cbRef.current(state);
    });
    return () => {
      unsubscribe();
    };
  }, [scopeId, enabled]);
}
