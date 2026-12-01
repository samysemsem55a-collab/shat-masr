import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Gamepad2,
  Trophy,
  Coins,
  Cpu,
  Users,
  Swords,
  RotateCcw,
  Crown,
  Dices,
  Send,
  UserPlus,
  X,
  Search
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { toast } from '../utils/appToast';
import { User } from '../types/chat';
import { isUserAdminOrOwner } from '../data/seedData';
import {
  subscribeToLeaderboardUsers,
  sendGameChallengeInvite,
  respondToGameChallenge,
  subscribeToGameMatch,
  updateGameMatchState,
} from '../services/firebase';
import { realtimeSocket } from '../services/realtimeSocket';
import { getRankDisplayMeta } from '../utils/userRanks';
import { AvatarWithFrame } from './AvatarWithFrame';
import { sounds } from '../utils/soundEffects';
import { VerifiedBadge } from '../utils/verifiedBadge';
import { LudoRoyalLogo, ActiveLudoRef, PendingLudoStartRequest } from './LudoGamePanel';

export interface AcceptedExternalChallenge {
  matchId: string;
  opponentId: string;
  opponentName: string;
  opponentAvatar?: string;
  wager: number;
}

interface GamesViewProps {
  currentUser: User;
  allOnlineUsers?: User[];
  onUpdateCoins: (newCoins: number) => void;
  onOpenWallet: () => void;
  externalAcceptedChallenge?: AcceptedExternalChallenge | null;
  onConsumeExternalChallenge?: () => void;
  externalLudoMatchRef?: ActiveLudoRef | null;
  onConsumeExternalLudoMatchRef?: () => void;
  externalQuickInviteUser?: User | null;
  onConsumeExternalQuickInviteUser?: () => void;
  onOpenLudoFullWindow?: () => void;
  onLaunchLudo?: (req: PendingLudoStartRequest) => void;
}

type CellValue = 'X' | 'O' | null;

const WINNING_LINES: [number, number, number][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6]
];

function evaluateBoard(board: CellValue[]): { winner: 'X' | 'O' | 'draw' | null; line: number[] | null } {
  for (const [a, b, c] of WINNING_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line: [a, b, c] };
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winner: 'draw', line: null };
  }
  return { winner: null, line: null };
}

function chooseSmartAiMove(board: CellValue[]): number {
  const empty = board
    .map((val, idx) => (val === null ? idx : -1))
    .filter((idx) => idx !== -1);
  if (empty.length === 0) return -1;

  // 1. Win immediately if possible
  for (const idx of empty) {
    const copy = [...board];
    copy[idx] = 'O';
    if (evaluateBoard(copy).winner === 'O') return idx;
  }
  // 2. Block player winning move
  for (const idx of empty) {
    const copy = [...board];
    copy[idx] = 'X';
    if (evaluateBoard(copy).winner === 'X') return idx;
  }
  // 3. Smart tactical preference (center / corners) with slight human feel (winnable)
  if (board[4] === null && Math.random() < 0.75) return 4;
  const corners = [0, 2, 6, 8].filter((i) => board[i] === null);
  if (corners.length > 0 && Math.random() < 0.72) {
    return corners[Math.floor(Math.random() * corners.length)];
  }
  return empty[Math.floor(Math.random() * empty.length)];
}

export const GamesView: React.FC<GamesViewProps> = ({
  currentUser,
  allOnlineUsers = [],
  onUpdateCoins,
  onOpenWallet,
  externalAcceptedChallenge = null,
  onConsumeExternalChallenge,
  externalLudoMatchRef = null,
  onConsumeExternalLudoMatchRef,
  externalQuickInviteUser = null,
  onConsumeExternalQuickInviteUser,
  onOpenLudoFullWindow,
  onLaunchLudo,
}) => {
  const isStrictOwner = isUserAdminOrOwner(currentUser);
  const [activeSubTab, setActiveSubTab] = useState<'ludo' | 'tictactoe' | 'leaderboard'>('ludo');
  const [ludoPlayersCount, setLudoPlayersCount] = useState<2 | 3 | 4>(2);
  const [ludoWager, setLudoWager] = useState<number>(0);
  const [pendingLudoInviteIds, setPendingLudoInviteIds] = useState<Record<string, boolean>>({});
  const [isLudoInviteModalOpen, setIsLudoInviteModalOpen] = useState(false);
  const [ludoInviteSearch, setLudoInviteSearch] = useState('');
  const pendingInviteTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    return () => {
      Object.values(pendingInviteTimersRef.current).forEach((t) => clearTimeout(t));
      pendingInviteTimersRef.current = {};
    };
  }, []);

  useEffect(() => {
    if (externalLudoMatchRef || externalQuickInviteUser) {
      setActiveSubTab('ludo');
      setPendingLudoInviteIds({});
    }
  }, [externalLudoMatchRef, externalQuickInviteUser]);

  // Keep fresh coins ref for async WS / AI timeouts
  const coinsRef = useRef<number>(currentUser.coins || 0);
  useEffect(() => {
    coinsRef.current = currentUser.coins || 0;
  }, [currentUser.coins]);

  // Live Leaderboard State
  const [leaders, setLeaders] = useState<User[]>([]);
  useEffect(() => {
    const unsub = subscribeToLeaderboardUsers((users) => {
      setLeaders(users || []);
    });
    return () => unsub();
  }, []);

  // =========================================================================
  // TIC-TAC-TOE (إكس أو) - Solo vs Smart AI & Live Online 1v1 Challenge
  // =========================================================================
  const [xoMode, setXoMode] = useState<'ai' | 'online'>('ai');
  const [xoWager, setXoWager] = useState<number>(0);
  const [xoBoard, setXoBoard] = useState<CellValue[]>(Array(9).fill(null));
  const [xoTurn, setXoTurn] = useState<'X' | 'O'>('X');
  const [xoMySymbol, setXoMySymbol] = useState<'X' | 'O'>('X');
  const [xoWagerLocked, setXoWagerLocked] = useState<boolean>(false);
  const [xoAiThinking, setXoAiThinking] = useState<boolean>(false);
  const [xoStats, setXoStats] = useState({ wins: 0, draws: 0, losses: 0 });

  // Online Match State
  const [onlineOpponent, setOnlineOpponent] = useState<User | null>(null);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [pendingSentInviteTo, setPendingSentInviteTo] = useState<string | null>(null);
  const [pendingSentMatch, setPendingSentMatch] = useState<{
    matchId: string;
    targetUser: User;
    wager: number;
  } | null>(null);
  const rematchSeqRef = useRef<number>(0);
  const [incomingInvite, setIncomingInvite] = useState<{
    matchId: string;
    fromId: string;
    fromName: string;
    fromAvatar?: string;
    wager: number;
  } | null>(null);

  const boardResult = useMemo(() => evaluateBoard(xoBoard), [xoBoard]);
  const settledMatchRef = useRef<string | null>(null);

  const resetLocalAiBoard = () => {
    setXoBoard(Array(9).fill(null));
    setXoTurn('X');
    setXoMySymbol('X');
    setXoWagerLocked(false);
    setXoAiThinking(false);
    settledMatchRef.current = null;
  };

  // Settle AI game outcomes & rewards
  useEffect(() => {
    if (xoMode !== 'ai') return;
    if (!boardResult.winner) return;
    const roundKey = `ai_${xoBoard.join('')}`;
    if (settledMatchRef.current === roundKey) return;
    settledMatchRef.current = roundKey;

    if (boardResult.winner === 'X') {
      sounds.playGiftFanfare();
      confetti({ particleCount: 75, spread: 60, origin: { y: 0.6 } });
      setXoStats((s) => ({ ...s, wins: s.wins + 1 }));
      const prize = xoWager > 0 ? xoWager * 2 : 15;
      onUpdateCoins(coinsRef.current + prize);
      toast.success(`🎉 مبروك الفوز! حصلت على +${prize.toLocaleString()} كوينز`);
    } else if (boardResult.winner === 'draw') {
      sounds.playMessageSent();
      setXoStats((s) => ({ ...s, draws: s.draws + 1 }));
      if (xoWager > 0 && xoWagerLocked && !isStrictOwner) {
        onUpdateCoins(coinsRef.current + xoWager);
        toast.info(`تعادل! تم استرجاع ${xoWager} كوينز إلى رصيدك 🤝`);
      } else {
        toast.info('تعادل عادل! جرب جولة أخرى 🤝');
      }
    } else {
      sounds.playMessageSent();
      setXoStats((s) => ({ ...s, losses: s.losses + 1 }));
      toast.error('فاز الكمبيوتر هذه المرة! حاول مرة أخرى 🤖');
    }
  }, [boardResult.winner, xoMode, xoBoard, xoWager, xoWagerLocked, isStrictOwner, onUpdateCoins]);

  // AI turn trigger
  useEffect(() => {
    if (xoMode !== 'ai' || xoTurn !== 'O' || boardResult.winner) return;
    setXoAiThinking(true);
    const t = setTimeout(() => {
      setXoBoard((prev) => {
        if (evaluateBoard(prev).winner) return prev;
        const move = chooseSmartAiMove(prev);
        if (move === -1) return prev;
        const next = [...prev];
        next[move] = 'O';
        return next;
      });
      setXoTurn('X');
      setXoAiThinking(false);
    }, 520);
    return () => clearTimeout(t);
  }, [xoMode, xoTurn, boardResult.winner]);

  // Listen for Live Tic-Tac-Toe WebSocket Signals
  useEffect(() => {
    const unsub = realtimeSocket.subscribeToTicTacToeSignals((signal) => {
      if (!signal || signal.fromId === currentUser.id) return;

      if (signal.type === 'invite' && signal.targetId === currentUser.id) {
        sounds.playMessageReceived();
        setIncomingInvite({
          matchId: signal.matchId,
          fromId: signal.fromId,
          fromName: signal.fromName || 'عضو شات مصر',
          fromAvatar: signal.fromAvatar,
          wager: Number(signal.wager) || 0
        });
        toast.info(`⚔️ تحدي إكس أو جديد من ${signal.fromName || 'عضو'}!`, { duration: 6000 });
        return;
      }

      if (signal.type === 'accept' && signal.targetId === currentUser.id) {
        if (signal.wager > 0 && !isStrictOwner) {
          if (coinsRef.current < signal.wager) {
            toast.error('رصيدك غير كافٍ للرهان في هذا التحدي');
            return;
          }
          onUpdateCoins(Math.max(0, coinsRef.current - signal.wager));
        }
        setPendingSentInviteTo(null);
        setXoMode('online');
        setActiveSubTab('tictactoe');
        setActiveMatchId(signal.matchId);
        setXoWager(Number(signal.wager) || 0);
        setXoWagerLocked(Number(signal.wager) > 0);
        setXoMySymbol('X');
        setXoTurn('X');
        setXoBoard(Array(9).fill(null));
        settledMatchRef.current = null;
        setOnlineOpponent({
          id: signal.fromId,
          name: signal.fromName || 'منافس',
          username: signal.fromId,
          avatar: signal.fromAvatar || '',
          bio: '',
          country: 'مصر',
          countryFlag: '🇪🇬',
          role: 'member',
          coins: 0,
          earningsEgp: 0,
          earningsUsd: 0,
          vipBadge: '',
          frameStyle: '',
          profileWallpaper: '',
          fontPreference: 'cairo',
          isOnline: true,
          status: 'online',
          joinedAt: '',
          gender: 'male',
          level: 1,
          likesReceived: 0,
          giftsReceivedCount: 0
        });
        sounds.playCoinsReward();
        toast.success(`بدأ التحدي المباشر ضد ${signal.fromName}! دورك الآن (X) 🎮`);
        return;
      }

      if (signal.type === 'decline' && signal.targetId === currentUser.id) {
        setPendingSentInviteTo(null);
        toast.info(`اعتذر ${signal.fromName || 'العضو'} عن التحدي حالياً`);
        return;
      }

      if (signal.type === 'move' && signal.matchId && signal.matchId === activeMatchId) {
        const idx = Number(signal.index);
        const symbol: 'X' | 'O' = signal.symbol === 'X' ? 'X' : 'O';
        if (idx >= 0 && idx < 9) {
          sounds.playMessageSent();
          setXoBoard((prev) => {
            if (prev[idx] !== null) return prev;
            const next = [...prev];
            next[idx] = symbol;
            return next;
          });
          setXoTurn(symbol === 'X' ? 'O' : 'X');
        }
        return;
      }

      if (signal.type === 'rematch' && signal.matchId && signal.matchId === activeMatchId) {
        setXoBoard(Array(9).fill(null));
        setXoTurn('X');
        settledMatchRef.current = null;
        toast.info('بدأت جولة جديدة! 🎯');
        return;
      }

      if (signal.type === 'forfeit' && signal.matchId && signal.matchId === activeMatchId) {
        if (settledMatchRef.current !== `forfeit_${activeMatchId}`) {
          settledMatchRef.current = `forfeit_${activeMatchId}`;
          const prize = xoWager > 0 ? xoWager * 2 : 20;
          onUpdateCoins(coinsRef.current + prize);
          setXoStats((s) => ({ ...s, wins: s.wins + 1 }));
          sounds.playGiftFanfare();
          toast.success(`انسحب المنافس! فزت بالجولة (+${prize} كوينز) 🏆`);
        }
        setActiveMatchId(null);
        setOnlineOpponent(null);
        setXoWagerLocked(false);
      }
    });
    return () => unsub();
  }, [currentUser.id, activeMatchId, isStrictOwner, xoWager, onUpdateCoins]);

  // Apply challenge accepted from global banner (App.tsx)
  useEffect(() => {
    if (!externalAcceptedChallenge) return;
    setXoMode('online');
    setActiveSubTab('tictactoe');
    setActiveMatchId(externalAcceptedChallenge.matchId);
    setXoWager(externalAcceptedChallenge.wager);
    setXoWagerLocked(externalAcceptedChallenge.wager > 0);
    setXoMySymbol('O');
    setXoTurn('X');
    setXoBoard(Array(9).fill(null));
    settledMatchRef.current = null;
    rematchSeqRef.current = 0;
    setOnlineOpponent({
      id: externalAcceptedChallenge.opponentId,
      name: externalAcceptedChallenge.opponentName,
      username: externalAcceptedChallenge.opponentId,
      avatar: externalAcceptedChallenge.opponentAvatar || '',
      bio: '',
      country: 'مصر',
      countryFlag: '🇪🇬',
      role: 'member',
      coins: 0,
      earningsEgp: 0,
      earningsUsd: 0,
      vipBadge: '',
      frameStyle: '',
      profileWallpaper: '',
      fontPreference: 'cairo',
      isOnline: true,
      status: 'online',
      joinedAt: '',
      gender: 'male',
      level: 1,
      likesReceived: 0,
      giftsReceivedCount: 0,
    });
    onConsumeExternalChallenge?.();
  }, [externalAcceptedChallenge, onConsumeExternalChallenge]);

  // Dedicated Firestore onSnapshot: Challenger waits for opponent acceptance/decline reliably
  useEffect(() => {
    if (!pendingSentMatch?.matchId) return;
    const unsub = subscribeToGameMatch(pendingSentMatch.matchId, (match) => {
      if (!match) return;
      if (match.status === 'active') {
        if (pendingSentMatch.wager > 0 && !isStrictOwner) {
          if (coinsRef.current < pendingSentMatch.wager) {
            toast.error('رصيدك غير كافٍ للرهان في هذا التحدي');
            setPendingSentInviteTo(null);
            setPendingSentMatch(null);
            return;
          }
          onUpdateCoins(Math.max(0, coinsRef.current - pendingSentMatch.wager));
        }
        setPendingSentInviteTo(null);
        setPendingSentMatch(null);
        setXoMode('online');
        setActiveSubTab('tictactoe');
        setActiveMatchId(match.id);
        setXoWager(match.wager);
        setXoWagerLocked(match.wager > 0);
        setXoMySymbol('X');
        setXoTurn(match.turn);
        setXoBoard(match.board);
        settledMatchRef.current = null;
        rematchSeqRef.current = match.rematchSeq || 0;
        setOnlineOpponent(pendingSentMatch.targetUser);
        sounds.playCoinsReward();
        toast.success(`بدأ التحدي المباشر ضد ${match.playerOName || pendingSentMatch.targetUser.name}! دورك الآن (X) 🎮`);
      } else if (match.status === 'declined') {
        setPendingSentInviteTo(null);
        setPendingSentMatch(null);
        toast.info(`اعتذر ${match.playerOName || pendingSentMatch.targetUser.name} عن التحدي حالياً`);
      }
    });
    return () => unsub();
  }, [pendingSentMatch, isStrictOwner, onUpdateCoins]);

  // Dedicated Firestore onSnapshot: Active Live Tic-Tac-Toe Match State Sync
  useEffect(() => {
    if (!activeMatchId) return;
    const unsub = subscribeToGameMatch(activeMatchId, (match) => {
      if (!match) return;
      if (match.status === 'forfeited' && match.forfeitedBy && match.forfeitedBy !== currentUser.id) {
        if (settledMatchRef.current !== `forfeit_${activeMatchId}`) {
          settledMatchRef.current = `forfeit_${activeMatchId}`;
          const prize = xoWager > 0 ? xoWager * 2 : 20;
          onUpdateCoins(coinsRef.current + prize);
          setXoStats((s) => ({ ...s, wins: s.wins + 1 }));
          sounds.playGiftFanfare();
          toast.success(`انسحب المنافس! فزت بالجولة (+${prize} كوينز) 🏆`);
        }
        setActiveMatchId(null);
        setOnlineOpponent(null);
        setXoWagerLocked(false);
        return;
      }
      if (match.rematchSeq > rematchSeqRef.current) {
        rematchSeqRef.current = match.rematchSeq;
        settledMatchRef.current = null;
        setXoBoard(match.board);
        setXoTurn(match.turn);
        toast.info('بدأت جولة جديدة! 🎯');
        return;
      }
      setXoBoard(match.board);
      setXoTurn(match.turn);
    });
    return () => unsub();
  }, [activeMatchId, currentUser.id, xoWager, onUpdateCoins]);

  // Settle Online Challenge Result
  useEffect(() => {
    if (xoMode !== 'online' || !activeMatchId || !boardResult.winner) return;
    const key = `online_${activeMatchId}_${xoBoard.join('')}`;
    if (settledMatchRef.current === key) return;
    settledMatchRef.current = key;

    if (boardResult.winner === xoMySymbol) {
      sounds.playGiftFanfare();
      confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
      setXoStats((s) => ({ ...s, wins: s.wins + 1 }));
      const prize = xoWager > 0 ? xoWager * 2 : 25;
      onUpdateCoins(coinsRef.current + prize);
      toast.success(`🏆 مبروك فزت في التحدي المباشر! +${prize.toLocaleString()} كوينز`);
    } else if (boardResult.winner === 'draw') {
      sounds.playMessageSent();
      setXoStats((s) => ({ ...s, draws: s.draws + 1 }));
      if (xoWager > 0 && !isStrictOwner) {
        onUpdateCoins(coinsRef.current + xoWager);
      }
      toast.info('تعادل مشوق بينكما! 🤝');
    } else {
      sounds.playMessageSent();
      setXoStats((s) => ({ ...s, losses: s.losses + 1 }));
      toast.error('فاز منافسك في هذه الجولة! اطلب جولة ثأرية ⚔️');
    }
  }, [boardResult.winner, xoMode, activeMatchId, xoBoard, xoMySymbol, xoWager, isStrictOwner, onUpdateCoins]);

  const handleCellClick = (idx: number) => {
    if (xoBoard[idx] !== null || boardResult.winner) return;

    if (xoMode === 'ai') {
      if (xoTurn !== 'X' || xoAiThinking) return;
      // Lock wager on first move
      if (!xoWagerLocked && xoWager > 0 && !isStrictOwner) {
        if (coinsRef.current < xoWager) {
          toast.warning(`رصيدك أقل من رهان ${xoWager} كوينز!`);
          return;
        }
        onUpdateCoins(Math.max(0, coinsRef.current - xoWager));
        setXoWagerLocked(true);
      }
      sounds.playMessageSent();
      const next = [...xoBoard];
      next[idx] = 'X';
      setXoBoard(next);
      setXoTurn('O');
      return;
    }

    // Online Live Match
    if (!activeMatchId || !onlineOpponent) return;
    if (xoTurn !== xoMySymbol) {
      toast.info('انتظر دور المنافس الآن ⏳');
      return;
    }
    sounds.playMessageSent();
    const next = [...xoBoard];
    next[idx] = xoMySymbol;
    const nextTurn = xoMySymbol === 'X' ? 'O' : 'X';
    setXoBoard(next);
    setXoTurn(nextTurn);
    updateGameMatchState(activeMatchId, {
      board: next,
      turn: nextTurn,
      status: 'active',
    }).catch(() => {});
    realtimeSocket.sendTicTacToeSignal(onlineOpponent.id, {
      type: 'move',
      matchId: activeMatchId,
      fromId: currentUser.id,
      targetId: onlineOpponent.id,
      index: idx,
      symbol: xoMySymbol
    });
  };

  const handleSendOnlineChallenge = (target: User) => {
    if (!isStrictOwner && xoWager > 0 && coinsRef.current < xoWager) {
      toast.warning(`تحتاج إلى ${xoWager} كوينز لبدء التحدي بهذا الرهان`);
      onOpenWallet();
      return;
    }
    const matchId = `xo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setPendingSentInviteTo(target.id);
    setPendingSentMatch({ matchId, targetUser: target, wager: xoWager });
    sendGameChallengeInvite({
      matchId,
      fromUser: currentUser,
      targetUserId: target.id,
      wager: xoWager,
      gameType: 'tictactoe',
    }).catch(() => {});
    realtimeSocket.sendTicTacToeSignal(target.id, {
      type: 'invite',
      matchId,
      fromId: currentUser.id,
      fromName: currentUser.name,
      fromAvatar: currentUser.avatar,
      targetId: target.id,
      wager: xoWager
    });
    toast.success(`تم إرسال دعوة تحدي إكس أو إلى ${target.name} ⚔️`);
  };

  const handleAcceptIncomingInvite = () => {
    if (!incomingInvite) return;
    if (!isStrictOwner && incomingInvite.wager > 0 && coinsRef.current < incomingInvite.wager) {
      toast.warning(`تحتاج إلى ${incomingInvite.wager} كوينز لقبول هذا التحدي!`);
      return;
    }
    if (!isStrictOwner && incomingInvite.wager > 0) {
      onUpdateCoins(Math.max(0, coinsRef.current - incomingInvite.wager));
    }
    respondToGameChallenge({
      userId: currentUser.id,
      matchId: incomingInvite.matchId,
      acceptorUser: currentUser,
      status: 'accepted',
    }).catch(() => {});
    realtimeSocket.sendTicTacToeSignal(incomingInvite.fromId, {
      type: 'accept',
      matchId: incomingInvite.matchId,
      fromId: currentUser.id,
      fromName: currentUser.name,
      fromAvatar: currentUser.avatar,
      targetId: incomingInvite.fromId,
      wager: incomingInvite.wager
    });
    setXoMode('online');
    setActiveSubTab('tictactoe');
    setActiveMatchId(incomingInvite.matchId);
    setXoWager(incomingInvite.wager);
    setXoWagerLocked(incomingInvite.wager > 0);
    setXoMySymbol('O');
    setXoTurn('X');
    setXoBoard(Array(9).fill(null));
    settledMatchRef.current = null;
    rematchSeqRef.current = 0;
    setOnlineOpponent({
      id: incomingInvite.fromId,
      name: incomingInvite.fromName,
      username: incomingInvite.fromId,
      avatar: incomingInvite.fromAvatar || '',
      bio: '',
      country: 'مصر',
      countryFlag: '🇪🇬',
      role: 'member',
      coins: 0,
      earningsEgp: 0,
      earningsUsd: 0,
      vipBadge: '',
      frameStyle: '',
      profileWallpaper: '',
      fontPreference: 'cairo',
      isOnline: true,
      status: 'online',
      joinedAt: '',
      gender: 'male',
      level: 1,
      likesReceived: 0,
      giftsReceivedCount: 0
    });
    setIncomingInvite(null);
    sounds.playCoinsReward();
  };

  const handleDeclineIncomingInvite = () => {
    if (!incomingInvite) return;
    respondToGameChallenge({
      userId: currentUser.id,
      matchId: incomingInvite.matchId,
      acceptorUser: currentUser,
      status: 'declined',
    }).catch(() => {});
    realtimeSocket.sendTicTacToeSignal(incomingInvite.fromId, {
      type: 'decline',
      matchId: incomingInvite.matchId,
      fromId: currentUser.id,
      fromName: currentUser.name,
      targetId: incomingInvite.fromId
    });
    setIncomingInvite(null);
  };

  const handleOnlineRematch = () => {
    if (!onlineOpponent || !activeMatchId) return;
    if (!isStrictOwner && xoWager > 0 && coinsRef.current < xoWager) {
      toast.warning(`رصيدك أقل من رهان ${xoWager} كوينز`);
      return;
    }
    if (!isStrictOwner && xoWager > 0) {
      onUpdateCoins(Math.max(0, coinsRef.current - xoWager));
    }
    const emptyBoard = Array(9).fill(null);
    const nextSeq = rematchSeqRef.current + 1;
    rematchSeqRef.current = nextSeq;
    setXoBoard(emptyBoard);
    setXoTurn('X');
    settledMatchRef.current = null;
    updateGameMatchState(activeMatchId, {
      board: emptyBoard,
      turn: 'X',
      status: 'active',
      rematchSeq: nextSeq,
    }).catch(() => {});
    realtimeSocket.sendTicTacToeSignal(onlineOpponent.id, {
      type: 'rematch',
      matchId: activeMatchId,
      fromId: currentUser.id,
      targetId: onlineOpponent.id
    });
  };

  const handleForfeitOnline = () => {
    if (onlineOpponent && activeMatchId) {
      updateGameMatchState(activeMatchId, {
        status: 'forfeited',
        forfeitedBy: currentUser.id,
      }).catch(() => {});
      realtimeSocket.sendTicTacToeSignal(onlineOpponent.id, {
        type: 'forfeit',
        matchId: activeMatchId,
        fromId: currentUser.id,
        targetId: onlineOpponent.id
      });
    }
    setActiveMatchId(null);
    setOnlineOpponent(null);
    setXoBoard(Array(9).fill(null));
    setXoWagerLocked(false);
    settledMatchRef.current = null;
  };

  const availableOpponents = useMemo(
    () => allOnlineUsers.filter((u) => u.id && u.id !== currentUser.id),
    [allOnlineUsers, currentUser.id]
  );

  return (
    <div className="pb-24 pt-3 px-3 sm:px-4 max-w-4xl mx-auto space-y-3.5" dir="rtl">
      {/* Incoming Online Challenge Notification Banner */}
      {incomingInvite && (
        <div className="rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white p-3.5 shadow-lg flex flex-wrap items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center text-lg shrink-0">
              ⚔️
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-black truncate">
                يتحداك {incomingInvite.fromName} في لعبة إكس أو (XO)!
              </p>
              <p className="text-[11px] text-indigo-100">
                {incomingInvite.wager > 0
                  ? `الرهان: ${incomingInvite.wager} كوينز (الفائز يربح ${incomingInvite.wager * 2} 🪙)`
                  : 'مباراة ودية مجانية بدون رهان'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleAcceptIncomingInvite}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-black shadow-sm cursor-pointer transition"
            >
              قبول التحدي ⚔️
            </button>
            <button
              type="button"
              onClick={handleDeclineIncomingInvite}
              className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer transition"
            >
              رفض
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm">
        <div>
          <h1 className="text-base sm:text-xl font-black text-slate-900 flex items-center gap-2">
            <span>الألعاب ولوحة الصدارة</span>
            <Gamepad2 className="w-5 h-5 text-indigo-600" />
          </h1>
          <p className="text-xs text-slate-500">
            تحدي اللودو الملكي وإكس أو (XO) أونلاين أو ضد الذكاء الاصطناعي، وجوائز كوينز فورية
          </p>
        </div>

        {!isStrictOwner && (
          <button
            type="button"
            onClick={onOpenWallet}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-black transition cursor-pointer shrink-0"
          >
            <Coins className="w-3.5 h-3.5 text-amber-600" />
            <span>{currentUser.coins.toLocaleString()} 🪙</span>
          </button>
        )}
      </div>

      {/* Sub-Tabs — Ludo First & Primary */}
      <div className="flex items-center gap-1.5 sm:gap-2 border-b border-slate-200 pb-2 overflow-x-auto scrollbar-none">
        <button
          type="button"
          onClick={() => setActiveSubTab('ludo')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
            activeSubTab === 'ludo'
              ? 'bg-gradient-to-r from-rose-600 to-amber-500 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
          }`}
        >
          <Dices className="w-4 h-4" />
          <span>لعبة اللودو</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('tictactoe')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
            activeSubTab === 'tictactoe'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
          }`}
        >
          <Swords className="w-4 h-4" />
          <span>لعبة إكس أو (XO)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('leaderboard')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
            activeSubTab === 'leaderboard'
              ? 'bg-amber-500 text-slate-950 shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
          }`}
        >
          <Trophy className="w-4 h-4" />
          <span>لوحة الصدارة ({leaders.length})</span>
        </button>
      </div>

      {activeSubTab === 'ludo' && (
        <div className="space-y-3.5">
          {/* Ludo Royal Launcher Card — Opens Directly in Locked Full Screen */}
          <div className="bg-gradient-to-br from-[#0b2f75] via-[#1346a8] to-[#071f4f] border-2 border-amber-300/65 rounded-2xl p-4 sm:p-5 shadow-xl text-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <LudoRoyalLogo className="w-12 h-12 sm:w-14 sm:h-14" />
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-black text-amber-200 truncate">
                    لعبة اللودو الملكية (ملء الشاشة)
                  </h2>
                  <p className="text-xs text-sky-100/90 mt-0.5">
                    نرد ثلاثي الأبعاد، حركة سلسة 60fps، ولعب مباشر أونلاين أو ضد الكمبيوتر الذكي
                  </p>
                </div>
              </div>

              {onOpenLudoFullWindow && (
                <button
                  type="button"
                  onClick={onOpenLudoFullWindow}
                  className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black shadow-md cursor-pointer transition active:scale-95 shrink-0"
                >
                  فتح طاولة اللودو
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-[#072154]/80 border border-white/15 space-y-2">
                <div className="text-xs font-black text-amber-200 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-sky-300" />
                  <span>عدد اللاعبين في الطاولة:</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {([2, 3, 4] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setLudoPlayersCount(cnt)}
                      className={`py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                        ludoPlayersCount === cnt
                          ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-sm'
                          : 'bg-white/10 hover:bg-white/20 text-white border-white/20'
                      }`}
                    >
                      {cnt} لاعبين
                    </button>
                  ))}
                </div>
              </div>

              {!isStrictOwner && (
                <div className="p-3 rounded-xl bg-[#072154]/80 border border-white/15 space-y-2">
                  <div className="text-xs font-black text-amber-200 flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5 text-amber-300" />
                    <span>رهان الكوينز (اختياري):</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[0, 25, 50, 100].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setLudoWager(amt)}
                        className={`py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                          ludoWager === amt
                            ? 'bg-emerald-500 text-white border-emerald-300 shadow-sm'
                            : 'bg-white/10 hover:bg-white/20 text-white border-white/20'
                        }`}
                      >
                        {amt === 0 ? 'مجاني' : `${amt} 🪙`}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (onLaunchLudo) {
                    onLaunchLudo({ type: 'bot', playerCount: ludoPlayersCount, wager: ludoWager });
                  } else {
                    onOpenLudoFullWindow?.();
                  }
                }}
                className="py-3 px-4 rounded-xl bg-gradient-to-l from-emerald-500 to-teal-600 hover:brightness-110 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-lg active:scale-[0.99] transition cursor-pointer"
              >
                <Cpu className="w-4 h-4" />
                <span>ابدأ فوراً ({ludoPlayersCount} لاعبين مع الكمبيوتر)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLudoInviteSearch('');
                  setIsLudoInviteModalOpen(true);
                }}
                className="py-3 px-4 rounded-xl bg-gradient-to-l from-rose-500 via-pink-600 to-amber-500 hover:brightness-110 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-lg active:scale-[0.99] transition cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>إنشاء طاولة أونلاين ودعوة صديق 🎲</span>
              </button>
            </div>
          </div>

          {/* Quick Invite Online Players — Opens Game Only After Friend Accepts */}
          <div id="games-ludo-online-invite-list" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-emerald-500" />
                <span>ادعُ لاعباً متصلاً للودو ({availableOpponents.length})</span>
              </h3>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                طاولة {ludoPlayersCount} لاعبين
              </span>
            </div>

            {availableOpponents.length === 0 ? (
              <div className="text-center py-5 text-xs text-slate-500 dark:text-slate-400">
                لا يوجد أعضاء متصلون حالياً — يمكنك بدء مباراة سريعة ضد الكمبيوتر بالأعلى!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-0.5">
                {availableOpponents.slice(0, 16).map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AvatarWithFrame user={u} size="xs" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-black text-slate-900 dark:text-white truncate">{u.name}</span>
                          <VerifiedBadge verified={u.verified} size="xs" />
                        </div>
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">متصل الآن</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(pendingLudoInviteIds[u.id])}
                      onClick={() => {
                        setPendingLudoInviteIds((prev) => ({ ...prev, [u.id]: true }));
                        if (pendingInviteTimersRef.current[u.id]) {
                          clearTimeout(pendingInviteTimersRef.current[u.id]);
                        }
                        pendingInviteTimersRef.current[u.id] = setTimeout(() => {
                          delete pendingInviteTimersRef.current[u.id];
                          setPendingLudoInviteIds((prev) => {
                            if (!prev[u.id]) return prev;
                            const next = { ...prev };
                            delete next[u.id];
                            return next;
                          });
                        }, 15000);
                        if (onLaunchLudo) {
                          onLaunchLudo({
                            type: 'invite_user',
                            targetUser: u,
                            playerCount: ludoPlayersCount,
                            wager: ludoWager,
                          });
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded-xl text-white text-[11px] font-black flex items-center gap-1 shrink-0 shadow-xs transition ${
                        pendingLudoInviteIds[u.id]
                          ? 'bg-emerald-600/90 cursor-default'
                          : 'bg-gradient-to-r from-rose-500 to-amber-500 hover:brightness-110 cursor-pointer'
                      }`}
                    >
                      <Send className="w-3 h-3" />
                      <span>{pendingLudoInviteIds[u.id] ? 'بانتظار القبول ⏳' : 'دعوة لودو'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isLudoInviteModalOpen && (
            <div
              dir="rtl"
              onClick={() => setIsLudoInviteModalOpen(false)}
              className="fixed inset-0 z-[220] bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-label="دعوة لاعب متصل للودو"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
              >
                <div className="p-4 bg-gradient-to-l from-rose-600 via-pink-600 to-indigo-600 text-white flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
                      <UserPlus className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-black truncate">دعوة صديق لطاولة اللودو 🎲</h3>
                      <p className="text-[11px] text-rose-100">
                        المتصلون الآن: {availableOpponents.length} • ستفتح اللعبة فور قبوله
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsLudoInviteModalOpen(false)}
                    className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer transition"
                    aria-label="إغلاق"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-3.5 space-y-3 flex-1 min-h-0 flex flex-col">
                  <div className="relative shrink-0">
                    <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={ludoInviteSearch}
                      onChange={(e) => setLudoInviteSearch(e.target.value)}
                      placeholder="ابحث عن عضو متصل بالاسم..."
                      className="w-full pr-9 pl-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>

                  {(() => {
                    const q = ludoInviteSearch.trim().toLowerCase();
                    const filtered = q
                      ? availableOpponents.filter(
                          (u) =>
                            (u.name || '').toLowerCase().includes(q) ||
                            (u.username || '').toLowerCase().includes(q)
                        )
                      : availableOpponents;
                    if (filtered.length === 0) {
                      return (
                        <div className="py-8 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                          {availableOpponents.length === 0
                            ? 'لا يوجد أعضاء متصلون حالياً — جرب اللعب مع الكمبيوتر الذكي!'
                            : 'لا توجد نتائج مطابقة لبحثك'}
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-2 overflow-y-auto flex-1 pr-0.5">
                        {filtered.map((u) => (
                          <div
                            key={u.id}
                            className="flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:border-rose-300 dark:hover:border-rose-600 transition"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <AvatarWithFrame user={u} size="sm" showOnlineDot />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1 flex-wrap">
                                  <span className="text-xs font-black text-slate-900 dark:text-white break-words whitespace-normal leading-snug">
                                    {u.name}
                                  </span>
                                  <VerifiedBadge verified={u.verified} size="xs" />
                                </div>
                                <span className="text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                                  متصل الآن
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(pendingLudoInviteIds[u.id])}
                              onClick={() => {
                                setPendingLudoInviteIds((prev) => ({ ...prev, [u.id]: true }));
                                if (pendingInviteTimersRef.current[u.id]) {
                                  clearTimeout(pendingInviteTimersRef.current[u.id]);
                                }
                                pendingInviteTimersRef.current[u.id] = setTimeout(() => {
                                  delete pendingInviteTimersRef.current[u.id];
                                  setPendingLudoInviteIds((prev) => {
                                    if (!prev[u.id]) return prev;
                                    const next = { ...prev };
                                    delete next[u.id];
                                    return next;
                                  });
                                }, 15000);
                                if (onLaunchLudo) {
                                  onLaunchLudo({
                                    type: 'invite_user',
                                    targetUser: u,
                                    playerCount: ludoPlayersCount,
                                    wager: ludoWager,
                                  });
                                }
                              }}
                              className={`px-3 py-1.5 rounded-xl text-white text-[11px] font-black flex items-center gap-1.5 shrink-0 shadow-xs transition ${
                                pendingLudoInviteIds[u.id]
                                  ? 'bg-emerald-600/90 cursor-default'
                                  : 'bg-gradient-to-r from-rose-500 to-amber-500 hover:brightness-110 cursor-pointer active:scale-95'
                              }`}
                            >
                              <Send className="w-3 h-3" />
                              <span>{pendingLudoInviteIds[u.id] ? 'بانتظار القبول ⏳' : 'دعوة لودو'}</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Tic-Tac-Toe (إكس أو) - Solo vs Smart AI & Live Online Challenge */}
      {activeSubTab === 'tictactoe' && (
        <div className="space-y-3.5">
          {/* Scoreboard + Mode Switch */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    if (activeMatchId) handleForfeitOnline();
                    setXoMode('ai');
                    resetLocalAiBoard();
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                    xoMode === 'ai' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>ضد الكمبيوتر الذكي</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setXoMode('online');
                    resetLocalAiBoard();
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                    xoMode === 'online' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>تحدي أونلاين ({availableOpponents.length})</span>
                </button>
              </div>

              <div className="flex items-center gap-2 text-[11px] font-black">
                <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                  فوز: {xoStats.wins}
                </span>
                <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                  تعادل: {xoStats.draws}
                </span>
                <span className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                  خسارة: {xoStats.losses}
                </span>
              </div>
            </div>

            {/* Coin Wager Selector */}
            {!xoWagerLocked && !activeMatchId && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span className="text-xs font-bold text-slate-700">قيمة الرهان بالعملات (اختياري):</span>
                <div className="flex items-center gap-1.5">
                  {[0, 25, 50, 100].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setXoWager(amt)}
                      className={`px-2.5 py-1 rounded-xl text-xs font-black border transition cursor-pointer ${
                        xoWager === amt
                          ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {amt === 0 ? 'مجاني ✨' : `${amt} 🪙`}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Online Challenge Lobby when no active online match */}
          {xoMode === 'online' && !activeMatchId ? (
            <div className="bg-white border border-slate-200 rounded-3xl p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <Swords className="w-4 h-4 text-emerald-600" />
                  <span>اختر عضواً متصلاً لتحديه مباشرة:</span>
                </h3>
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  {availableOpponents.length} متاح
                </span>
              </div>

              {availableOpponents.length === 0 ? (
                <div className="p-6 text-center rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="text-2xl">🎮</div>
                  <p className="text-xs font-bold text-slate-700">لا يوجد أعضاء آخرون متصلون في هذه اللحظة.</p>
                  <p className="text-[11px] text-slate-500">يمكنك اللعب الآن في وضع "ضد الكمبيوتر الذكي" والفوز بالكوينز!</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto">
                  {availableOpponents.map((peer) => {
                    const isInvited = pendingSentInviteTo === peer.id;
                    return (
                      <div
                        key={peer.id}
                        className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AvatarWithFrame user={peer} size="sm" showOnlineDot />
                          <div className="min-w-0 text-right">
                            <p className="text-xs font-black text-slate-900 truncate">{peer.name}</p>
                            <p className="text-[10px] text-emerald-600 font-bold">● متصل الآن</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isInvited}
                          onClick={() => handleSendOnlineChallenge(peer)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition shrink-0 cursor-pointer ${
                            isInvited
                              ? 'bg-amber-100 text-amber-800 border border-amber-200 cursor-default'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs'
                          }`}
                        >
                          {isInvited ? 'تم الإرسال ⏳' : 'تحدي ⚔️'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Active Game Board (AI or Online 1v1) */
            <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-sm space-y-4">
              {/* Match Status Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="text-xs font-black text-slate-900">
                  {xoMode === 'ai' ? (
                    <span>أنت (❌) vs الكمبيوتر الذكي (⭕)</span>
                  ) : (
                    <span>
                      أنت ({xoMySymbol === 'X' ? '❌' : '⭕'}) vs {onlineOpponent?.name} ({xoMySymbol === 'X' ? '⭕' : '❌'})
                    </span>
                  )}
                </div>
                <div className="text-xs font-black">
                  {boardResult.winner ? (
                    boardResult.winner === 'draw' ? (
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">تعادل 🤝</span>
                    ) : (
                      <span className={`px-2.5 py-1 rounded-full ${
                        boardResult.winner === xoMySymbol
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-700'
                      }`}>
                        {boardResult.winner === xoMySymbol ? 'أنت الفائز! 🏆' : 'فاز المنافس'}
                      </span>
                    )
                  ) : (
                    <span className={`px-2.5 py-1 rounded-full ${
                      xoTurn === xoMySymbol ? 'bg-indigo-100 text-indigo-700 animate-pulse' : 'bg-amber-50 text-amber-700'
                    }`}>
                      {xoTurn === xoMySymbol
                        ? 'دورك الآن!'
                        : xoMode === 'ai'
                        ? 'جاري تفكير الكمبيوتر...'
                        : `بانتظار حركة ${onlineOpponent?.name || 'المنافس'}...`}
                    </span>
                  )}
                </div>
              </div>

              {/* 3x3 XO Grid */}
              <div className="grid grid-cols-3 gap-2.5 max-w-[290px] mx-auto">
                {xoBoard.map((cell, idx) => {
                  const isWinCell = boardResult.line?.includes(idx);
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={Boolean(cell) || Boolean(boardResult.winner)}
                      onClick={() => handleCellClick(idx)}
                      className={`aspect-square rounded-2xl border-2 text-3xl sm:text-4xl font-black flex items-center justify-center transition-all ${
                        isWinCell
                          ? 'bg-emerald-50 border-emerald-500 scale-[1.03] shadow-md'
                          : cell
                          ? 'bg-slate-50 border-slate-200'
                          : 'bg-white border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 active:scale-95 cursor-pointer shadow-xs'
                      }`}
                    >
                      {cell === 'X' && <span className="text-indigo-600 drop-shadow-2xs">✕</span>}
                      {cell === 'O' && <span className="text-rose-500 drop-shadow-2xs">◯</span>}
                    </button>
                  );
                })}
              </div>

              {/* Round Controls */}
              <div className="flex items-center justify-center gap-2 pt-1">
                {xoMode === 'ai' ? (
                  <button
                    type="button"
                    onClick={resetLocalAiBoard}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{boardResult.winner ? 'لعب جولة جديدة' : 'إعادة اللوحة'}</span>
                  </button>
                ) : (
                  <>
                    {boardResult.winner && (
                      <button
                        type="button"
                        onClick={handleOnlineRematch}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer transition"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>جولة ثأرية ⚔️</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleForfeitOnline}
                      className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer transition"
                    >
                      إنهاء المباراة
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Live Real-Time Global Leaderboard */}
      {activeSubTab === 'leaderboard' && (
        <div className="space-y-2.5">
          <div className="p-3 bg-gradient-to-r from-indigo-50 to-amber-50 border border-indigo-200 rounded-2xl flex items-center justify-between text-xs shadow-sm">
            <span className="font-bold text-slate-800 flex items-center gap-1.5">
              <Crown className="w-4 h-4 text-amber-500" />
              <span>لوحة الشرف وتصنيف المتصدرين في شات مصر</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-black text-[10.5px]">
              تحديث لحظي مباشر
            </span>
          </div>

          {leaders.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-white border border-slate-200 space-y-2 shadow-sm">
              <div className="text-3xl">🏆</div>
              <p className="text-xs font-bold text-slate-700">جاري تحميل قائمة المتصدرين من قاعدة البيانات...</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {leaders.map((user, index) => {
                const rank = index + 1;
                const rankMeta = getRankDisplayMeta(user.role, user.vipBadge);
                const totalScore =
                  (Number(user.ratingPoints) || 0) +
                  Math.floor((Number(user.coins) || 0) / 25) +
                  (Number(user.giftsReceivedCount) || 0) * 15;
                return (
                  <div
                    key={user.id}
                    className={`p-3 rounded-2xl border flex items-center justify-between transition-all shadow-sm ${
                      rank === 1
                        ? 'bg-gradient-to-r from-amber-50 to-white border-amber-300'
                        : rank === 2
                        ? 'bg-gradient-to-r from-slate-50 to-white border-slate-300'
                        : rank === 3
                        ? 'bg-gradient-to-r from-orange-50 to-white border-orange-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full flex items-center justify-center font-black text-xs text-slate-700 shrink-0">
                        {rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`}
                      </div>

                      <AvatarWithFrame user={user} size="sm" showOnlineDot={user.isOnline} />

                      <div className="min-w-0 text-right">
                        <h4 className={`text-xs font-black truncate flex items-center gap-1 ${rankMeta.nameColorClass}`}>
                          <span className="truncate">{user.name}</span>
                          <VerifiedBadge verified={user.verified} size="xs" />
                          <span>{user.countryFlag || '🇪🇬'}</span>
                        </h4>
                        <span className="text-[10px] text-amber-700 font-bold">
                          {rankMeta.isPrivileged ? rankMeta.label : `المستوى ${user.level || 1}`}
                        </span>
                      </div>
                    </div>

                    <div className="text-left text-xs shrink-0">
                      <span className="text-emerald-600 font-black block text-xs tabular-nums">
                        {totalScore.toLocaleString()} نقطة
                      </span>
                      <span className="text-[9.5px] text-slate-500 tabular-nums">
                        {user.giftsReceivedCount || 0} هدية 🎁
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
