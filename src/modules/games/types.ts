export interface AcceptedExternalChallenge {
  matchId: string;
  opponentId: string;
  opponentName: string;
  opponentAvatar?: string;
  wager: number;
}

export interface GameChallengeInvite {
  id: string;
  matchId: string;
  gameType: 'tictactoe';
  fromId: string;
  fromName: string;
  fromAvatar?: string;
  targetId: string;
  wager: number;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
}

export interface TicTacToeMatchState {
  id: string;
  playerXId: string;
  playerXName: string;
  playerXAvatar?: string;
  playerOId: string;
  playerOName?: string;
  playerOAvatar?: string;
  board: Array<'X' | 'O' | null>;
  turn: 'X' | 'O';
  wager: number;
  status: 'pending' | 'active' | 'declined' | 'forfeited';
  rematchSeq: number;
  forfeitedBy?: string;
  createdAt: number;
  updatedAt: number;
}

export type CellValue = 'X' | 'O' | null;
