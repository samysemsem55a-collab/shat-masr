import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Radio, Sparkles, Swords, UserPlus, X } from 'lucide-react';
import { User } from '../../types/chat';
import { AvatarWithFrame } from '../../components/AvatarWithFrame';
import { VerifiedBadge } from '../../utils/verifiedBadge';
import { sounds } from '../../utils/soundEffects';
import { toast } from '../../utils/appToast';
import { getServerNowMs } from '../../utils/presenceStatus';
import { realtimeSocket } from '../../services/realtimeSocket';
import {
  joinLudoMatchmakingQueue,
  leaveLudoMatchmakingQueue,
  refreshLudoMatchmakingHeartbeat,
  tryPairWithWaitingLudoPlayer,
} from './ludoService';
import { useLudoMatchmakingQueue, useStartedRandomLudoRooms } from './useLudoHooks';
import { ActiveLudoRef, LudoMatchmakingQueueEntry, LudoMatchState, LudoPlayerCount } from './types';

interface LudoControlMatchmakerProps {
  currentUser: User;
  onMatchFound: (matchRef: ActiveLudoRef) => void;
  compact?: boolean;
}

export const LudoControlMatchmaker: React.FC<LudoControlMatchmakerProps> = ({
  currentUser,
  onMatchFound,
  compact = false,
}) => {
  const [waitingList, setWaitingList] = useState<LudoMatchmakingQueueEntry[]>([]);
  const [isQueued, setIsQueued] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [isPairing, setIsPairing] = useState(false);
  const [searchElapsedSec, setSearchElapsedSec] = useState(0);
  const [opponentCount, setOpponentCount] = useState<1 | 2 | 3>(1);
  const desiredPlayerCount: LudoPlayerCount = (opponentCount + 1) as LudoPlayerCount;
  const desiredPlayerCountRef = useRef<LudoPlayerCount>(desiredPlayerCount);
  desiredPlayerCountRef.current = desiredPlayerCount;
  const consumedMatchIdsRef = useRef<Set<string>>(new Set());
  const mountedAtRef = useRef<number>(getServerNowMs());
  const queuedSinceRef = useRef<number>(0);
  const isQueuedRef = useRef(false);
  const waitingListRef = useRef<LudoMatchmakingQueueEntry[]>([]);
  const [matchWatchUntilMs, setMatchWatchUntilMs] = useState(0);
  const matchWatchUntilRef = useRef<number>(0);
  const userCancelledRef = useRef<boolean>(false);
  isQueuedRef.current = isQueued;

  const tryInitiatePairing = useCallback(
    (candidate: LudoMatchmakingQueueEntry, others: LudoMatchmakingQueueEntry[]) => {
      if (isPairing || !candidate?.userId) return;
      setIsPairing(true);
      const extraWaiting = others.filter((o) => o.userId !== candidate.userId);
      tryPairWithWaitingLudoPlayer(
        currentUser,
        candidate,
        desiredPlayerCountRef.current,
        extraWaiting
      )
        .then((ref) => {
          if (ref && !consumedMatchIdsRef.current.has(ref.matchId)) {
            consumedMatchIdsRef.current.add(ref.matchId);
            isQueuedRef.current = false;
            matchWatchUntilRef.current = 0;
            setMatchWatchUntilMs(0);
            setIsQueued(false);
            sounds.playLudoInvite();
            toast.success(`⚡ تم التوصيل مع ${candidate.name}!`);
            onMatchFound(ref);
          }
        })
        .finally(() => {
          setIsPairing(false);
        });
    },
    [currentUser, isPairing, onMatchFound]
  );

  const handleQueueUpdate = useCallback(
    (waiting: LudoMatchmakingQueueEntry[], allEntries: LudoMatchmakingQueueEntry[]) => {
      const nowMs = getServerNowMs();
      const othersWaiting = waiting.filter((e) => e.userId !== currentUser.id);
      waitingListRef.current = othersWaiting;
      setWaitingList(othersWaiting);

      const selfEntry = allEntries.find((e) => e.userId === currentUser.id);
      if (
        selfEntry &&
        selfEntry.status === 'matched' &&
        selfEntry.matchedMatchId &&
        selfEntry.matchedHostId &&
        selfEntry.updatedAt >= mountedAtRef.current - 15000 &&
        !consumedMatchIdsRef.current.has(selfEntry.matchedMatchId)
      ) {
        consumedMatchIdsRef.current.add(selfEntry.matchedMatchId);
        isQueuedRef.current = false;
        matchWatchUntilRef.current = 0;
        setMatchWatchUntilMs(0);
        setIsQueued(false);
        setIsPairing(false);
        sounds.playLudoInvite();
        toast.success(
          selfEntry.pairedWithName
            ? `⚡ تم التوصيل مع ${selfEntry.pairedWithName}! انطلقت الطاولة`
            : '⚡ تم إيجاد منافس عشوائي! انطلقت الطاولة'
        );
        onMatchFound({
          hostId: selfEntry.matchedHostId,
          matchId: selfEntry.matchedMatchId,
        });
        return;
      }

      const stillWaiting = Boolean(
        selfEntry &&
          selfEntry.status === 'waiting' &&
          nowMs - (selfEntry.updatedAt || nowMs) < 90000
      );
      setIsQueued(stillWaiting);

      if (stillWaiting && othersWaiting.length > 0 && !isPairing) {
        const preferredCandidate = othersWaiting.find((o) => currentUser.id > o.userId);
        const fallbackReady = queuedSinceRef.current > 0 && nowMs - queuedSinceRef.current >= 1000;
        const candidate = preferredCandidate || (fallbackReady ? othersWaiting[0] : undefined);
        if (candidate) {
          tryInitiatePairing(candidate, othersWaiting);
        }
      }
    },
    [currentUser.id, isPairing, onMatchFound, tryInitiatePairing]
  );

  useLudoMatchmakingQueue(Boolean(currentUser?.id), handleQueueUpdate);

  const handleStartedRandomRoom = useCallback(
    (room: LudoMatchState) => {
      if (!room?.id || !room?.hostId) return;
      const watchActive = !userCancelledRef.current && Date.now() < matchWatchUntilRef.current;
      if (!isQueuedRef.current && !isPairing && !watchActive) return;
      if (consumedMatchIdsRef.current.has(room.id)) return;
      consumedMatchIdsRef.current.add(room.id);
      isQueuedRef.current = false;
      queuedSinceRef.current = 0;
      matchWatchUntilRef.current = 0;
      setMatchWatchUntilMs(0);
      setIsQueued(false);
      setIsPairing(false);
      sounds.playLudoInvite();
      const oppSeat = (room.seats || []).find((s) => s.playerType === 'human' && s.userId !== currentUser.id);
      toast.success(
        oppSeat?.name
          ? `⚡ تم التوصيل مع ${oppSeat.name}! انطلقت الطاولة`
          : '⚡ تم إيجاد منافس عشوائي! انطلقت الطاولة'
      );
      onMatchFound({
        hostId: room.hostId,
        matchId: room.id,
      });
    },
    [currentUser.id, isPairing, onMatchFound]
  );

  useStartedRandomLudoRooms(
    currentUser?.id,
    Boolean(currentUser?.id && (isQueued || isPairing || matchWatchUntilMs > Date.now())),
    queuedSinceRef.current || mountedAtRef.current,
    handleStartedRandomRoom
  );

  useEffect(() => {
    const onRequeue = () => {
      const nowMs = getServerNowMs();
      mountedAtRef.current = nowMs;
      queuedSinceRef.current = nowMs;
      isQueuedRef.current = true;
      userCancelledRef.current = false;
      const watchUntil = Date.now() + 180000;
      matchWatchUntilRef.current = watchUntil;
      setMatchWatchUntilMs(watchUntil);
      setIsPairing(false);
      setSearchElapsedSec(0);
      setIsQueued(true);
    };
    window.addEventListener('shatmasr:ludo_requeue', onRequeue);
    return () => {
      window.removeEventListener('shatmasr:ludo_requeue', onRequeue);
    };
  }, []);

  // Instant WebSocket LUDO_MATCHED handler so pairing opens board with zero delay
  useEffect(() => {
    if (!currentUser?.id) return;
    return realtimeSocket.subscribeToLudoMatched((data) => {
      if (!data?.matchId || !data?.hostId) return;
      const watchActive = !userCancelledRef.current && Date.now() < matchWatchUntilRef.current;
      if (!isQueuedRef.current && !isPairing && !watchActive) return;
      if (consumedMatchIdsRef.current.has(data.matchId)) return;
      consumedMatchIdsRef.current.add(data.matchId);
      isQueuedRef.current = false;
      matchWatchUntilRef.current = 0;
      setMatchWatchUntilMs(0);
      setIsQueued(false);
      setIsPairing(false);
      sounds.playLudoInvite();
      toast.success(
        data.opponentName
          ? `⚡ تم التوصيل مع ${data.opponentName}! انطلقت الطاولة`
          : '⚡ تم إيجاد منافس عشوائي! انطلقت الطاولة'
      );
      onMatchFound({
        hostId: data.hostId,
        matchId: data.matchId,
      });
    });
  }, [currentUser?.id, isPairing, onMatchFound]);

  useEffect(() => {
    if (!isQueued || !currentUser?.id) {
      setSearchElapsedSec(0);
      return;
    }
    if (!queuedSinceRef.current) {
      queuedSinceRef.current = getServerNowMs();
    }
    const elapsedTimer = setInterval(() => {
      const startMs = queuedSinceRef.current || getServerNowMs();
      setSearchElapsedSec(Math.max(0, Math.floor((getServerNowMs() - startMs) / 1000)));
    }, 1000);
    const heartbeatTimer = setInterval(() => {
      refreshLudoMatchmakingHeartbeat(currentUser.id).catch(() => {});
    }, 12000);
    const pairFallbackTimer = setInterval(() => {
      const nowMs = getServerNowMs();
      if (
        !isPairing &&
        waitingListRef.current.length > 0 &&
        queuedSinceRef.current > 0 &&
        nowMs - queuedSinceRef.current >= 1000
      ) {
        tryInitiatePairing(waitingListRef.current[0], waitingListRef.current);
      }
    }, 1000);
    return () => {
      clearInterval(elapsedTimer);
      clearInterval(heartbeatTimer);
      clearInterval(pairFallbackTimer);
    };
  }, [isQueued, currentUser?.id, isPairing, tryInitiatePairing]);

  useEffect(() => {
    const cleanupQueue = () => {
      if (isQueuedRef.current && currentUser?.id) {
        isQueuedRef.current = false;
        leaveLudoMatchmakingQueue(currentUser.id).catch(() => {});
      }
    };
    window.addEventListener('pagehide', cleanupQueue);
    window.addEventListener('beforeunload', cleanupQueue);
    return () => {
      window.removeEventListener('pagehide', cleanupQueue);
      window.removeEventListener('beforeunload', cleanupQueue);
      cleanupQueue();
    };
  }, [currentUser?.id]);

  const handleToggleQueue = async () => {
    if (!currentUser?.id) return;
    if (isQueued) {
      isQueuedRef.current = false;
      queuedSinceRef.current = 0;
      userCancelledRef.current = true;
      matchWatchUntilRef.current = 0;
      setMatchWatchUntilMs(0);
      setIsQueued(false);
      await leaveLudoMatchmakingQueue(currentUser.id);
      toast.info('تم الخروج من قائمة الانتظار العشوائي');
      return;
    }
    setIsJoining(true);
    try {
      const nowMs = getServerNowMs();
      mountedAtRef.current = nowMs;
      queuedSinceRef.current = nowMs;
      isQueuedRef.current = true;
      userCancelledRef.current = false;
      const watchUntil = Date.now() + 180000;
      matchWatchUntilRef.current = watchUntil;
      setMatchWatchUntilMs(watchUntil);
      setIsQueued(true);
      await joinLudoMatchmakingQueue(currentUser, 0, desiredPlayerCount);
      toast.success(`⚡ دخلت قائمة الكنترول العشوائي (${opponentCount} ${opponentCount === 1 ? 'خصم' : 'خصوم'}) — جارٍ انتظار المنافسين...`);
      if (waitingListRef.current.length > 0 && !isPairing) {
        const preferred = waitingListRef.current.find((o) => currentUser.id > o.userId);
        if (preferred) {
          tryInitiatePairing(preferred, waitingListRef.current);
        }
      }
    } finally {
      setIsJoining(false);
    }
  };

  const handleChallengeQueuedPlayer = async (entry: LudoMatchmakingQueueEntry) => {
    if (isPairing) return;
    setIsPairing(true);
    try {
      const extraWaiting = waitingList.filter((o) => o.userId !== entry.userId);
      const ref = await tryPairWithWaitingLudoPlayer(
        currentUser,
        entry,
        desiredPlayerCount,
        extraWaiting
      );
      if (ref && !consumedMatchIdsRef.current.has(ref.matchId)) {
        consumedMatchIdsRef.current.add(ref.matchId);
        setIsQueued(false);
        sounds.playLudoInvite();
        toast.success(`⚡ بدأت مواجهة عشوائية (${desiredPlayerCount} لاعبين) ضد ${entry.name}!`);
        onMatchFound(ref);
      } else {
        toast.info('هذا اللاعب بدأ مباراة للتو — جرب لاعباً آخر أو انتظر في الكنترول');
      }
    } finally {
      setIsPairing(false);
    }
  };

  return (
    <div
      dir="rtl"
      className={`rounded-2xl border transition ${
        compact
          ? 'p-3 bg-[#072154]/90 border-cyan-300/40 text-white'
          : 'p-3.5 sm:p-4 bg-gradient-to-br from-slate-900 via-[#0d2862] to-indigo-950 border-cyan-400/50 text-white shadow-lg'
      } space-y-2.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950 flex items-center justify-center shrink-0 shadow-md">
            <Radio className={`w-4.5 h-4.5 ${isQueued ? 'animate-pulse' : ''}`} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-xs sm:text-sm font-black text-cyan-200 flex items-center gap-1.5 flex-wrap">
              <span className="truncate">كنترول اللعب العشوائي المباشر</span>
              <span className="shrink-0 px-2 py-0.5 rounded-full bg-cyan-400/20 text-cyan-100 border border-cyan-300/45 text-[9.5px] font-black leading-none">
                مباشر ({waitingList.length})
              </span>
            </h3>
            <p className="text-[10.5px] text-sky-100/85 leading-snug">
              اختر عدد الخصوم ثم ادخل طابور الكنترول للعب مع منافسين عشوائيين فوراً
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isJoining || isPairing}
          onClick={handleToggleQueue}
          className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition active:scale-95 shadow-md ${
            isQueued
              ? 'bg-rose-500 hover:bg-rose-400 text-white'
              : 'bg-gradient-to-r from-cyan-400 to-sky-400 hover:brightness-110 text-slate-950'
          }`}
        >
          {isJoining || isPairing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : isQueued ? (
            <X className="w-3.5 h-3.5" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          <span>{isQueued ? 'إلغاء البحث العشوائي' : `ابحث عن ${opponentCount} ${opponentCount === 1 ? 'خصم' : 'خصوم'} ⚡`}</span>
        </button>
      </div>

      {/* Choose Opponent Count (1, 2, or 3 Opponents) Before Random Match */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/8 border border-white/15">
        <span className="text-[11px] font-black text-cyan-100 shrink-0">
          عدد الخصوم قبل اللعب:
        </span>
        <div className="grid grid-cols-3 gap-1.5 flex-1 max-w-[260px]">
          {([1, 2, 3] as const).map((cnt) => (
            <button
              key={cnt}
              type="button"
              disabled={isQueued || isJoining || isPairing}
              onClick={() => setOpponentCount(cnt)}
              className={`py-1.5 px-2 rounded-lg text-[10.5px] font-black border transition cursor-pointer disabled:opacity-60 ${
                opponentCount === cnt
                  ? 'bg-cyan-400 text-slate-950 border-cyan-200 shadow-xs'
                  : 'bg-white/10 hover:bg-white/20 text-white border-white/20'
              }`}
            >
              {cnt === 1 ? '1 خصم' : `${cnt} خصوم`}
            </button>
          ))}
        </div>
      </div>

      {isQueued && (
        <div className="px-3 py-2 rounded-xl bg-cyan-500/15 border border-cyan-300/35 flex items-center justify-between gap-2 text-[11px] font-bold text-cyan-100">
          <div className="flex items-center gap-2 min-w-0">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300 shrink-0" />
            <span className="truncate">
              {searchElapsedSec >= 30
                ? `لسه بندور... (${desiredPlayerCount} لاعبين)`
                : `جاري البحث عن خصم... (${desiredPlayerCount} لاعبين)`}
            </span>
          </div>
          <button
            type="button"
            onClick={handleToggleQueue}
            className="px-2 py-1 rounded-lg bg-rose-500/90 hover:bg-rose-500 text-white text-[10px] font-black shrink-0 cursor-pointer"
          >
            إلغاء
          </button>
        </div>
      )}

      {waitingList.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="text-[10.5px] font-black text-cyan-200/90 flex items-center gap-1">
            <UserPlus className="w-3 h-3" />
            <span>لاعبون متاحون الآن في الكنترول:</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {waitingList.map((entry) => {
              const fakeUser: User = {
                id: entry.userId,
                name: entry.name,
                username: entry.userId,
                avatar: entry.avatar || '',
                bio: '',
                country: entry.country || 'مصر',
                countryFlag: entry.countryFlag || '🇪🇬',
                role: entry.role || 'member',
                coins: 0,
                earningsEgp: 0,
                earningsUsd: 0,
                vipBadge: entry.vipBadge || '',
                frameStyle: '',
                profileWallpaper: '',
                fontPreference: 'cairo',
                isOnline: true,
                status: 'online',
                joinedAt: new Date().toISOString(),
                gender: 'male',
                level: 1,
                likesReceived: 0,
                giftsReceivedCount: 0,
              };
              return (
                <div
                  key={entry.userId}
                  className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/10 border border-white/15"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AvatarWithFrame user={fakeUser} size="sm" showOnlineDot />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-black text-white truncate">{entry.name}</span>
                        <VerifiedBadge verified={false} size="xs" />
                      </div>
                      <span className="text-[10px] text-cyan-200 font-bold">
                        {entry.countryFlag || '🇪🇬'} جاهز للعب الآن
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isPairing}
                    onClick={() => handleChallengeQueuedPlayer(entry)}
                    className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-yellow-300 hover:brightness-105 text-slate-950 text-[11px] font-black flex items-center gap-1 shrink-0 cursor-pointer transition active:scale-95 shadow-xs"
                  >
                    <Swords className="w-3 h-3" />
                    <span>العب</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
