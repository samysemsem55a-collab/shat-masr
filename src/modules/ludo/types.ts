import { User } from '../../types/chat';

export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';
export type LudoPlayerCount = 2 | 3 | 4;

export interface LudoSeat {
  color: LudoColor;
  playerType: 'human' | 'bot' | 'empty';
  userId: string;
  name: string;
  avatar?: string;
  joined: boolean;
  role?: User['role'];
  vipBadge?: User['vipBadge'];
  country?: string;
  countryFlag?: string;
}

export interface LudoReaction {
  id: string;
  senderId: string;
  senderName: string;
  color: LudoColor;
  emoji: string;
  label?: string;
  createdAt: number;
}

export interface LudoMatchState {
  id: string;
  roomId?: string;
  hostId: string;
  hostName: string;
  playerCount: LudoPlayerCount;
  wager: number;
  status: 'lobby' | 'waiting' | 'started' | 'playing' | 'finished' | 'cancelled';
  type?: 'invite' | 'random';
  players?: string[];
  playerNames?: string[];
  cancelledBy?: string;
  matchSource?: 'local' | 'invite' | 'random_control';
  seats: LudoSeat[];
  tokens: Record<LudoColor, number[]>;
  turnIndex: number;
  diceValue: number | null;
  phase: 'roll' | 'move';
  consecutiveSixes: number;
  golden7Used?: boolean;
  lastActionText?: string;
  winnerColor?: LudoColor | null;
  winnerName?: string;
  finishOrder?: LudoColor[];
  coinsAwarded?: boolean;
  coinsAwardedAmount?: number;
  latestReaction?: LudoReaction | null;
  createdAt: number;
  updatedAt: number;
}

export interface LudoInvite {
  id: string;
  roomId?: string;
  matchId: string;
  fromId?: string;
  toId?: string;
  fromUserId?: string;
  toUserId?: string;
  fromName?: string;
  toName?: string;
  hostId: string;
  hostName: string;
  hostAvatar?: string;
  targetId: string;
  seatColor?: LudoColor;
  playerCount: LudoPlayerCount;
  wager: number;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
}

export interface LudoAcceptNotice {
  id: string;
  matchId: string;
  hostId: string;
  acceptorId: string;
  acceptorName: string;
  acceptorAvatar?: string;
  status: 'unread' | 'seen';
  createdAt: number;
}

export interface LudoMatchmakingQueueEntry {
  id: string;
  uid?: string;
  userId: string;
  name: string;
  avatar?: string;
  role?: User['role'];
  vipBadge?: User['vipBadge'];
  country?: string;
  countryFlag?: string;
  wager: number;
  desiredPlayerCount?: LudoPlayerCount;
  status: 'waiting' | 'matched' | 'cancelled';
  matchedMatchId?: string;
  matchedHostId?: string;
  pairedWithId?: string;
  pairedWithName?: string;
  joinedAt?: number;
  updatedAt: number;
}

export interface ActiveLudoRef {
  hostId: string;
  matchId: string;
}

export type PendingLudoStartRequest =
  | { type: 'bot'; playerCount: LudoPlayerCount; wager: number }
  | { type: 'online_lobby'; playerCount: LudoPlayerCount; wager: number }
  | { type: 'invite_user'; targetUser: User; playerCount: LudoPlayerCount; wager: number };
