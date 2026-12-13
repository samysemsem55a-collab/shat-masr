import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Users,
  Cpu,
  Coins,
  Crown,
  RotateCcw,
  Send,
  CheckCircle2,
  UserPlus,
  Sparkles,
  Smile,
  ArrowRight,
  Mic,
  MicOff,
  MessageCircle,
  Volume2,
  VolumeX,
  ShieldAlert,
  X,
  Share2,
  Search,
  Loader2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { User } from '../../types/chat';
import { claimVerifiedLudoWinCoinsApi } from '../../services/firebase';
import { AvatarWithFrame } from '../../components/AvatarWithFrame';
import { VerifiedBadge } from '../../utils/verifiedBadge';
import { sounds } from '../../utils/soundEffects';
import { toast } from '../../utils/appToast';
import { isUserAdminOrOwner } from '../../data/seedData';
import { realtimeSocket } from '../../services/realtimeSocket';
import {
  ActiveLudoRef,
  LudoColor,
  LudoMatchState,
  LudoPlayerCount,
  LudoReaction,
  LudoSeat,
  PendingLudoStartRequest,
} from './types';
import {
  CLOCKWISE_COLORS,
  COLOR_META,
  DICE_DOTS,
  DICE_FACE_ROTATION,
  QUICK_EMOTIONS,
  QUICK_LUDO_PHRASES,
  SAFE_TRACK_INDICES,
  YARD_SLOTS,
  buildFallbackLudoUser,
  createInitialTokens,
  findNearestSafeJumpProgress,
  getBoardCellMeta,
  getGlobalTrackIndex,
  getMovableTokenIndices,
  getSeatColorsForCount,
  getTokenBoardCoords,
  pickBestBotMove,
  rotateCoords,
} from './constants';
import {
  cancelLudoRoomBeforeStart,
  createLudoMatch,
  joinLudoMatchmakingQueue,
  sendLudoInvite,
  sendLudoLiveEvent,
  sendLudoReaction,
  subscribeToLudoLiveEvents,
  updateLudoMatch,
} from './ludoService';
import { useLudoMatchSubscription } from './useLudoHooks';
import { LudoControlMatchmaker } from './LudoControlMatchmaker';
import { useAdaptiveRefreshRate } from '../../utils/adaptiveRefresh';

export type { ActiveLudoRef, PendingLudoStartRequest };

const isMatchPlaying = (status?: LudoMatchState['status']): boolean =>
  status === 'playing' || status === 'started';

const isMatchWaiting = (status?: LudoMatchState['status']): boolean =>
  status === 'lobby' || status === 'waiting';

const FUNNY_LUDO_CAPTURE_REACTIONS: Array<{ emoji: string; boardLabel: string; chatLabel: string }> = [
  { emoji: '🤣', boardLabel: '🤣 باي باي يا نجم!', chatLabel: 'باي باي يا نجم! رجعت البيت 😂' },
  { emoji: '🍽️', boardLabel: '🍽️ أكلته بالهنا!', chatLabel: 'أكلته بالهنا والشفا! 😋' },
  { emoji: '😜', boardLabel: '😜 راحت عليك!', chatLabel: 'راحت عليك يا معلم! 😜' },
  { emoji: '💥', boardLabel: '💥 طخ بوم على القاعدة!', chatLabel: 'طخ بوم! على القاعدة عدل 💥' },
  { emoji: '😂', boardLabel: '😂 نورت بيتك تاني!', chatLabel: 'نورت بيتك من تاني! 🤣' },
];

interface LudoGamePanelProps {
  currentUser: User;
  allOnlineUsers: User[];
  onUpdateCoins: (newCoins: number) => void;
  onOpenWallet: () => void;
  externalLudoMatchRef?: ActiveLudoRef | null;
  onConsumeExternalLudoMatchRef?: () => void;
  externalQuickInviteUser?: User | null;
  onConsumeExternalQuickInviteUser?: () => void;
  externalStartRequest?: PendingLudoStartRequest | null;
  onConsumeExternalStartRequest?: () => void;
  fullWindow?: boolean;
  onCloseWindow?: () => void;
  onOpenPrivateMessages?: () => void;
  unreadPrivateCount?: number;
  onOpenUserProfile?: (user: User) => void;
  onInviteCreatedRoom?: (ref: ActiveLudoRef) => void;
  reconcileEpoch?: number;
}

const LudoTeardropPin: React.FC<{
  color: LudoColor;
  uid: string;
  highlighted?: boolean;
  avatar?: string;
  isBot?: boolean;
}> = ({ color, uid, highlighted, avatar, isBot }) => {
  const reactUid = useId().replace(/:/g, '');
  const meta = COLOR_META[color];
  const shellGradId = `ludoPinBody_${uid}_${reactUid}`;
  const coreGradId = `ludoPinCore_${uid}_${reactUid}`;
  const avatarClipId = `ludoPinAvatarClip_${uid}_${reactUid}`;
  const showAvatar = Boolean(avatar && !isBot);

  return (
    <svg
      viewBox="0 0 40 44"
      className="w-full h-full overflow-visible select-none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={shellGradId} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor={meta.pinInnerLight} />
          <stop offset="55%" stopColor={meta.pinInnerDark} />
          <stop offset="100%" stopColor={meta.pinOuter} />
        </linearGradient>
        <radialGradient id={coreGradId} cx="38%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="72%" stopColor="#f8fafc" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </radialGradient>
        {showAvatar && (
          <clipPath id={avatarClipId}>
            <circle cx="20" cy="15.6" r="12.2" />
          </clipPath>
        )}
      </defs>
      {highlighted && (
        <circle
          cx="20"
          cy="16.5"
          r="18.2"
          fill="none"
          stroke="#fde047"
          strokeWidth="2.3"
          className="animate-ping"
          style={{ transformOrigin: '20px 16.5px' }}
        />
      )}
      <ellipse cx="20" cy="39.4" rx="9.8" ry="2.4" fill="rgba(0,0,0,0.42)" />
      <path
        d="M20 1.8 C10.6 1.8 4.8 8.0 4.8 15.6 C4.8 24.4 17.3 35.4 19.3 37.7 C19.7 38.2 20.3 38.2 20.7 37.7 C22.7 35.4 35.2 24.4 35.2 15.6 C35.2 8.0 29.4 1.8 20 1.8 Z"
        fill={`url(#${shellGradId})`}
        stroke={highlighted ? '#fef08a' : '#0f172a'}
        strokeWidth={highlighted ? '2.1' : '1.45'}
        strokeLinejoin="round"
      />
      <circle
        cx="20"
        cy="15.6"
        r="13.2"
        fill={`url(#${coreGradId})`}
        stroke={meta.pinOuter}
        strokeWidth="1.05"
      />
      {!showAvatar && (
        <circle
          cx="20"
          cy="15.6"
          r="5.8"
          fill={`url(#${shellGradId})`}
          stroke="rgba(15,23,42,0.22)"
          strokeWidth="0.7"
        />
      )}
      {showAvatar && (
        <>
          <image
            href={avatar}
            x="7.8"
            y="3.4"
            width="24.4"
            height="24.4"
            clipPath={`url(#${avatarClipId})`}
            preserveAspectRatio="xMidYMid slice"
          />
          <circle
            cx="20"
            cy="15.6"
            r="12.2"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.2"
          />
          <circle
            cx="20"
            cy="15.6"
            r="13.0"
            fill="none"
            stroke={meta.pinOuter}
            strokeWidth="0.95"
          />
        </>
      )}
      <ellipse
        cx="14.4"
        cy="7.6"
        rx="2.0"
        ry="0.9"
        transform="rotate(-28 14.4 7.6)"
        fill="rgba(255,255,255,0.68)"
      />
    </svg>
  );
};

const Dice3D: React.FC<{ value: number; rolling: boolean; compact?: boolean }> = ({
  value,
  rolling,
  compact = false,
}) => {
  const isGolden7 = !rolling && value === 7;
  const tz = compact ? 14 : 20;
  const faces: Array<{ num: number; transform: string }> = [
    { num: 1, transform: `rotateY(0deg) translateZ(${tz}px)` },
    { num: 2, transform: `rotateY(90deg) translateZ(${tz}px)` },
    { num: 3, transform: `rotateX(90deg) translateZ(${tz}px)` },
    { num: 4, transform: `rotateX(-90deg) translateZ(${tz}px)` },
    { num: 5, transform: `rotateY(-90deg) translateZ(${tz}px)` },
    { num: 6, transform: `rotateY(180deg) translateZ(${tz}px)` },
  ];

  if (isGolden7) {
    return (
      <div
        className={`relative z-30 flex items-center justify-center shrink-0 overflow-visible bg-gradient-to-br from-amber-950 via-yellow-900 to-amber-950 border-2 border-yellow-300 shadow-[0_0_20px_rgba(250,204,21,0.95)] animate-pulse ${
          compact ? 'w-10 h-10 p-1 rounded-xl' : 'w-14 h-14 p-1.5 rounded-2xl'
        }`}
      >
        <div className="w-full h-full rounded-[7px] bg-gradient-to-br from-yellow-200 via-amber-400 to-yellow-600 border border-yellow-100 shadow-inner flex items-center justify-center relative">
          <span className="font-black text-amber-950 drop-shadow-[0_1px_0_rgba(255,255,255,0.85)] text-lg leading-none">
            7
          </span>
          <span className="absolute -top-1 -right-1 text-[9px] leading-none">✨</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`ludo-dice-scene relative z-30 flex items-center justify-center shrink-0 overflow-visible bg-[#051a45]/95 border border-amber-300/70 shadow-inner ${
        compact ? 'w-10 h-10 p-1.5 rounded-xl' : 'w-14 h-14 p-2 rounded-2xl'
      }`}
    >
      <div
        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full bg-black/55 blur-[2px] ${
          compact ? 'bottom-1 w-6 h-1.5' : 'bottom-1.5 w-8 h-2'
        }`}
        aria-hidden="true"
      />
      <div
        className={`ludo-dice-cube relative ${compact ? 'w-7 h-7' : 'w-10 h-10'} ${rolling ? 'rolling' : ''}`}
        style={!rolling ? { transform: DICE_FACE_ROTATION[value] || DICE_FACE_ROTATION[6] } : undefined}
      >
        {faces.map((f) => {
          const dots = DICE_DOTS[f.num];
          return (
            <div
              key={f.num}
              style={{ transform: f.transform }}
              className={`ludo-dice-face absolute inset-0 bg-gradient-to-br from-white via-[#f8fafc] to-[#dce3ee] border-[1.5px] border-amber-400/95 shadow-[inset_0_2px_4px_rgba(255,255,255,0.95),inset_0_-2px_4px_rgba(100,116,139,0.22)] grid grid-cols-3 grid-rows-3 ${
                compact ? 'rounded-[6px] p-1 gap-[1px]' : 'rounded-[9px] p-1.5 gap-0.5'
              }`}
            >
              {Array.from({ length: 9 }).map((_, idx) => (
                <div key={idx} className="flex items-center justify-center">
                  {dots.includes(idx) && (
                    <span
                      className={`rounded-full shadow-[inset_0_1px_1.5px_rgba(0,0,0,0.45)] ${
                        compact ? 'w-[4.5px] h-[4.5px]' : 'w-[7px] h-[7px]'
                      } ${
                        f.num === 6 || f.num === 1
                          ? 'bg-gradient-to-b from-rose-500 to-red-700'
                          : 'bg-gradient-to-b from-slate-700 to-slate-950'
                      }`}
                    />
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const LudoPortraitSvg: React.FC<{ isBot: boolean; color: LudoColor }> = ({ isBot, color }) => {
  const bgStop: Record<LudoColor, [string, string]> = {
    red: ['#fb7185', '#9f1239'],
    green: ['#34d399', '#065f46'],
    yellow: ['#fbbf24', '#92400e'],
    blue: ['#38bdf8', '#075985'],
  };
  const [c1, c2] = bgStop[color];
  if (isBot) {
    return (
      <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id={`botbg_${color}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={c1} />
            <stop offset="100%" stopColor={c2} />
          </linearGradient>
        </defs>
        <rect width="40" height="40" fill={`url(#botbg_${color})`} />
        <line x1="20" y1="5" x2="20" y2="10" stroke="#fde047" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="20" cy="4.5" r="2.2" fill="#fde047" />
        <rect x="9" y="10" width="22" height="17" rx="6" fill="#f8fafc" stroke="#1e293b" strokeWidth="1.4" />
        <rect x="12" y="14" width="16" height="7" rx="3.2" fill="#0f172a" />
        <circle cx="16.2" cy="17.5" r="1.8" fill="#38bdf8" />
        <circle cx="23.8" cy="17.5" r="1.8" fill="#38bdf8" />
        <path d="M16 23.5 Q20 25.5 24 23.5" fill="none" stroke="#475569" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M9 39 C9 32 14 29 20 29 C26 29 31 32 31 39 Z" fill="#e2e8f0" stroke="#1e293b" strokeWidth="1.2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
      <defs>
        <linearGradient id={`usrbg_${color}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={c1} />
          <stop offset="100%" stopColor={c2} />
        </linearGradient>
      </defs>
      <rect width="40" height="40" fill={`url(#usrbg_${color})`} />
      <circle cx="20" cy="15.5" r="6.8" fill="#fef3c7" stroke="#78350f" strokeWidth="1.1" />
      <path d="M8.5 39 C9 30.5 14 26.5 20 26.5 C26 26.5 31 30.5 31.5 39 Z" fill="#f8fafc" stroke="#334155" strokeWidth="1.1" />
    </svg>
  );
};

export const LudoRoyalLogo: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 64 64" className={`${className} shrink-0 select-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]`} aria-hidden="true">
    <defs>
      <linearGradient id="ludoLogoRim" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#fef08a" />
        <stop offset="48%" stopColor="#f59e0b" />
        <stop offset="100%" stopColor="#b45309" />
      </linearGradient>
      <linearGradient id="ludoCrownGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#fef9c3" />
        <stop offset="55%" stopColor="#facc15" />
        <stop offset="100%" stopColor="#d97706" />
      </linearGradient>
    </defs>
    <path
      d="M19 16 L22 6 L28 11.5 L32 4.5 L36 11.5 L42 6 L45 16 Z"
      fill="url(#ludoCrownGrad)"
      stroke="#78350f"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <circle cx="22" cy="5.5" r="1.8" fill="#ef4444" stroke="#78350f" strokeWidth="0.9" />
    <circle cx="32" cy="4" r="2.1" fill="#38bdf8" stroke="#78350f" strokeWidth="0.9" />
    <circle cx="42" cy="5.5" r="1.8" fill="#22c55e" stroke="#78350f" strokeWidth="0.9" />
    <rect x="8" y="15" width="48" height="44" rx="11" fill="url(#ludoLogoRim)" stroke="#451a03" strokeWidth="1.6" />
    <rect x="11" y="18" width="42" height="38" rx="8.5" fill="#0f172a" />
    <path d="M13 20.5 Q13 19.5 14 19.5 H31.5 V36.5 H13 Z" fill="#e51a2e" />
    <path d="M32.5 19.5 H50 Q51 19.5 51 20.5 V36.5 H32.5 Z" fill="#0ea94b" />
    <path d="M13 37.5 H31.5 V54.5 H14 Q13 54.5 13 53.5 Z" fill="#0088e8" />
    <path d="M32.5 37.5 H51 V53.5 Q51 54.5 50 54.5 H32.5 Z" fill="#ffd200" />
    <rect x="29" y="19.5" width="6" height="35" fill="#ffffff" opacity="0.94" />
    <rect x="13" y="34" width="38" height="6" fill="#ffffff" opacity="0.94" />
    <g transform="translate(32 37) rotate(-10)">
      <rect x="-10" y="-10" width="20" height="20" rx="4.5" fill="#ffffff" stroke="#b45309" strokeWidth="1.8" />
      <circle cx="-4.5" cy="-4.5" r="1.85" fill="#e51a2e" />
      <circle cx="4.5" cy="-4.5" r="1.85" fill="#e51a2e" />
      <circle cx="0" cy="0" r="1.85" fill="#e51a2e" />
      <circle cx="-4.5" cy="4.5" r="1.85" fill="#e51a2e" />
      <circle cx="4.5" cy="4.5" r="1.85" fill="#e51a2e" />
    </g>
  </svg>
);

const LudoStaticBoard = React.memo<{ rotSteps?: 0 | 1 | 2 | 3 }>(({ rotSteps = 0 }) => {
  const invSteps = ((4 - rotSteps) % 4) as 0 | 1 | 2 | 3;

  const yardFrames = (
    [
      { top: 1, left: 1, color: 'border-rose-300' },
      { top: 1, left: 10, color: 'border-emerald-300' },
      { top: 10, left: 10, color: 'border-amber-300' },
      { top: 10, left: 1, color: 'border-sky-300' },
    ] as const
  ).map((yf) => {
    const [r1, c1] = rotateCoords(yf.top, yf.left, rotSteps);
    const [r2, c2] = rotateCoords(yf.top + 3, yf.left + 3, rotSteps);
    return {
      top: Math.min(r1, r2),
      left: Math.min(c1, c2),
      color: yf.color,
    };
  });

  return (
    <div className="absolute inset-0 rounded-[14px] overflow-hidden bg-white">
      <div className="grid grid-cols-[repeat(15,minmax(0,1fr))] grid-rows-[repeat(15,minmax(0,1fr))] w-full h-full">
        {Array.from({ length: 225 }).map((_, i) => {
          const r = Math.floor(i / 15);
          const c = i % 15;
          const [lr, lc] = rotateCoords(r, c, invSteps);
          const cell = getBoardCellMeta(lr, lc);

          if (cell.type === 'yard') {
            const bgMap: Record<LudoColor, string> = {
              red: 'bg-[#ef233c]',
              green: 'bg-[#16a34a]',
              yellow: 'bg-[#facc15]',
              blue: 'bg-[#0284c7]',
            };
            return (
              <div
                key={i}
                className={bgMap[cell.color]}
              />
            );
          }

          if (cell.type === 'goal') {
            return <div key={i} className="bg-white" />;
          }

          if (cell.type === 'home') {
            const homeBg: Record<LudoColor, string> = {
              red: 'bg-[#ef233c]',
              green: 'bg-[#16a34a]',
              yellow: 'bg-[#facc15]',
              blue: 'bg-[#0284c7]',
            };
            return (
              <div
                key={i}
                className={`${homeBg[cell.color]} border-[0.5px] border-slate-900/50`}
              />
            );
          }

          const startBg: Record<LudoColor, string> = {
            red: 'bg-[#ef233c] text-white',
            green: 'bg-[#16a34a] text-white',
            yellow: 'bg-[#facc15] text-slate-950',
            blue: 'bg-[#0284c7] text-white',
          };

          return (
            <div
              key={i}
              className={`border-[0.5px] border-slate-700/60 flex items-center justify-center relative ${
                cell.startColor
                  ? startBg[cell.startColor]
                  : cell.isStar
                  ? 'bg-amber-50/85'
                  : 'bg-white'
              }`}
            >
              {cell.startColor ? (
                <svg
                  viewBox="0 0 24 24"
                  className={`w-[62%] h-[62%] ${cell.startColor === 'yellow' ? 'text-amber-950/90' : 'text-white'} drop-shadow-xs`}
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M12 2.4l2.75 5.58 6.16.9-4.46 4.35 1.05 6.13L12 16.46l-5.5 2.9 1.05-6.13L3.09 8.88l6.16-.9L12 2.4z" />
                </svg>
              ) : cell.isStar ? (
                <svg
                  viewBox="0 0 24 24"
                  className="w-[62%] h-[62%] text-slate-600"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 2.6l2.75 5.55 6.12.89-4.43 4.32 1.04 6.1L12 16.58l-5.48 2.88 1.04-6.1-4.43-4.32 6.12-.89L12 2.6z" />
                </svg>
              ) : null}
            </div>
          );
        })}
      </div>

      {yardFrames.map((yPos, yi) => (
        <div
          key={yi}
          style={{
            top: `${(yPos.top / 15) * 100}%`,
            left: `${(yPos.left / 15) * 100}%`,
            width: `${(4 / 15) * 100}%`,
            height: `${(4 / 15) * 100}%`,
          }}
          className="absolute rounded-2xl bg-white border-[1.5px] border-slate-900/25 shadow-[inset_0_2px_6px_rgba(15,23,42,0.12)] pointer-events-none"
        />
      ))}

      <div
        style={{
          top: `${(6 / 15) * 100}%`,
          left: `${(6 / 15) * 100}%`,
          width: '20%',
          height: '20%',
        }}
        className="absolute pointer-events-none border-[0.8px] border-slate-800/80 overflow-hidden bg-white"
      >
        <svg viewBox="0 0 100 100" className="w-full h-full block" aria-hidden="true">
          <defs>
            <linearGradient id="ludoCenterRed" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#ef233c" />
              <stop offset="100%" stopColor="#f87171" />
            </linearGradient>
            <linearGradient id="ludoCenterGreen" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#16a34a" />
              <stop offset="100%" stopColor="#4ade80" />
            </linearGradient>
            <linearGradient id="ludoCenterYellow" x1="1" y1="0" x2="0" y2="0">
              <stop offset="0%" stopColor="#eab308" />
              <stop offset="100%" stopColor="#fde047" />
            </linearGradient>
            <linearGradient id="ludoCenterBlue" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
          </defs>
          <g transform={`rotate(${rotSteps * 90} 50 50)`}>
            <polygon points="0,0 50,50 0,100" fill="url(#ludoCenterRed)" stroke="#0f172a" strokeWidth="1.25" strokeLinejoin="round" />
            <polygon points="0,0 100,0 50,50" fill="url(#ludoCenterGreen)" stroke="#0f172a" strokeWidth="1.25" strokeLinejoin="round" />
            <polygon points="100,0 100,100 50,50" fill="url(#ludoCenterYellow)" stroke="#0f172a" strokeWidth="1.25" strokeLinejoin="round" />
            <polygon points="0,100 100,100 50,50" fill="url(#ludoCenterBlue)" stroke="#0f172a" strokeWidth="1.25" strokeLinejoin="round" />
          </g>
        </svg>
      </div>

      {(['red', 'green', 'yellow', 'blue'] as LudoColor[]).map((color) =>
        YARD_SLOTS[color].map(([sr, sc], idx) => {
          const [vr, vc] = rotateCoords(sr, sc, rotSteps);
          const slotBg: Record<LudoColor, string> = {
            red: 'bg-[#ef233c]',
            green: 'bg-[#16a34a]',
            yellow: 'bg-[#facc15]',
            blue: 'bg-[#0284c7]',
          };
          return (
            <div
              key={`slot_${color}_${idx}`}
              style={{
                top: `${((vr + 0.5) / 15) * 100}%`,
                left: `${((vc + 0.5) / 15) * 100}%`,
                width: `${(1.32 / 15) * 100}%`,
                height: `${(1.32 / 15) * 100}%`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${slotBg[color]} border-[1.5px] border-slate-900/30 shadow-[inset_0_2px_4px_rgba(0,0,0,0.18),0_1px_2px_rgba(0,0,0,0.12)] pointer-events-none`}
            />
          );
        })
      )}
    </div>
  );
});
LudoStaticBoard.displayName = 'LudoStaticBoard';

export const LudoGamePanel: React.FC<LudoGamePanelProps> = ({
  currentUser,
  allOnlineUsers,
  onUpdateCoins,
  onOpenWallet,
  externalLudoMatchRef = null,
  onConsumeExternalLudoMatchRef,
  externalQuickInviteUser = null,
  onConsumeExternalQuickInviteUser,
  externalStartRequest = null,
  onConsumeExternalStartRequest,
  fullWindow = false,
  onCloseWindow,
  onOpenUserProfile,
  onInviteCreatedRoom,
  reconcileEpoch = 0,
}) => {
  const adaptiveTiming = useAdaptiveRefreshRate();
  const adaptiveStepMsRef = useRef(adaptiveTiming.stepMs);
  adaptiveStepMsRef.current = adaptiveTiming.stepMs;

  const isStrictOwner = isUserAdminOrOwner(currentUser);
  const [playerCount, setPlayerCount] = useState<LudoPlayerCount>(2);
  const [wager, setWager] = useState<number>(0);
  const [matchMode, setMatchMode] = useState<'local' | 'online'>('local');
  const [activeMatch, setActiveMatch] = useState<LudoMatchState | null>(null);
  const [onlineHostRef, setOnlineHostRef] = useState<ActiveLudoRef | null>(null);
  const [isRolling, setIsRolling] = useState(false);
  const [isStepping, setIsStepping] = useState(false);
  const [steppingTokens, setSteppingTokens] = useState<Record<string, number>>({});
  const [invitedTargetIds, setInvitedTargetIds] = useState<Set<string>>(new Set());
  const [visibleReaction, setVisibleReaction] = useState<LudoReaction | null>(null);
  const [showInvitePicker, setShowInvitePicker] = useState(false);
  const [inviteSearchQuery, setInviteSearchQuery] = useState('');
  const [isLudoSoundMuted, setIsLudoSoundMuted] = useState(false);
  const [isLudoMicOn, setIsLudoMicOn] = useState(false);
  const LUDO_TURN_SECONDS = 30;
  const [turnSecondsLeft, setTurnSecondsLeft] = useState<number>(LUDO_TURN_SECONDS);
  const autoMovedTurnKeyRef = useRef<string>('');
  const timedOutTurnKeyRef = useRef<string>('');
  const golden7BotTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftShareMatchIdRef = useRef<string>(`ludo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const [exitConfirmMode, setExitConfirmMode] = useState<'close_window' | 'leave_match' | null>(null);
  const [verifiedWinCoins, setVerifiedWinCoins] = useState<number>(0);
  const [boardBurst, setBoardBurst] = useState<{
    id: number;
    row: number;
    col: number;
    label: string;
    tone: 'star' | 'home' | 'capture';
  } | null>(null);

  const isLudoSoundMutedRef = useRef(false);
  useEffect(() => {
    isLudoSoundMutedRef.current = isLudoSoundMuted;
  }, [isLudoSoundMuted]);

  const ludoMicStreamRef = useRef<MediaStream | null>(null);
  const stopLudoMic = () => {
    if (ludoMicStreamRef.current) {
      ludoMicStreamRef.current.getTracks().forEach((tr) => {
        try { tr.stop(); } catch {}
      });
      ludoMicStreamRef.current = null;
    }
    setIsLudoMicOn(false);
  };

  const toggleLudoMic = async () => {
    if (isLudoMicOn) {
      stopLudoMic();
      toast.info('تم إغلاق المايك في اللودو');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast.warning('المتصفح الحالي لا يدعم تشغيل الميكروفون');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      ludoMicStreamRef.current = stream;
      setIsLudoMicOn(true);
      toast.success('تم تشغيل المايك داخل اللودو 🎙️');
    } catch {
      setIsLudoMicOn(false);
      toast.warning('تعذر الوصول للميكروفون — تأكد من منح الإذن من المتصفح');
    }
  };

  const coinsRef = useRef(currentUser.coins || 0);
  useEffect(() => {
    coinsRef.current = currentUser.coins || 0;
  }, [currentUser.coins]);

  const reactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boardBurstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastReactionIdRef = useRef<string>('');
  const seenReactionIdsRef = useRef<Set<string>>(new Set());
  const lastReactionSentAtRef = useRef<number>(0);
  const settledMatchIdRef = useRef<string>('');
  const botTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noMoveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stepRafRef = useRef<number | null>(null);
  const pendingMatchWriteRef = useRef<Promise<void>>(Promise.resolve());
  const prevCommittedTokensRef = useRef<Record<LudoColor, number[]> | null>(null);
  const localSteppingKeyRef = useRef<string | null>(null);
  const lastRemoteSteppedKeyRef = useRef<string>('');
  const [transientAmanKeys, setTransientAmanKeys] = useState<Record<string, number>>({});
  const transientAmanTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const remoteRollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerTransientAman = (color: LudoColor, tokenIdx: number) => {
    const key = `${color}_${tokenIdx}`;
    const existingTimer = transientAmanTimersRef.current[key];
    if (existingTimer) clearTimeout(existingTimer);
    setTransientAmanKeys((prev) => ({ ...prev, [key]: Date.now() }));
    transientAmanTimersRef.current[key] = setTimeout(() => {
      setTransientAmanKeys((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      delete transientAmanTimersRef.current[key];
    }, 1850);
  };

  const triggerBoardBurst = (row: number, col: number, label: string, tone: 'star' | 'home' | 'capture') => {
    const id = Date.now() + Math.random();
    setBoardBurst({ id, row, col, label, tone });
    if (boardBurstTimerRef.current) clearTimeout(boardBurstTimerRef.current);
    boardBurstTimerRef.current = setTimeout(() => {
      setBoardBurst((curr) => (curr?.id === id ? null : curr));
    }, 1150);
  };

  const clearStepTimers = () => {
    if (stepRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(stepRafRef.current);
      stepRafRef.current = null;
    }
    stepTimersRef.current.forEach((t) => clearTimeout(t));
    stepTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      if (reactionTimerRef.current) clearTimeout(reactionTimerRef.current);
      if (boardBurstTimerRef.current) clearTimeout(boardBurstTimerRef.current);
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
      if (golden7BotTimerRef.current) clearTimeout(golden7BotTimerRef.current);
      if (noMoveTimerRef.current) clearTimeout(noMoveTimerRef.current);
      if (remoteRollTimeoutRef.current) clearTimeout(remoteRollTimeoutRef.current);
      Object.values(transientAmanTimersRef.current).forEach((t) => clearTimeout(t));
      transientAmanTimersRef.current = {};
      clearStepTimers();
      if (ludoMicStreamRef.current) {
        ludoMicStreamRef.current.getTracks().forEach((tr) => {
          try { tr.stop(); } catch {}
        });
        ludoMicStreamRef.current = null;
      }
    };
  }, []);

  const showFloatingReaction = (reaction: LudoReaction) => {
    if (!reaction?.id) return;
    if (reaction.id === lastReactionIdRef.current || seenReactionIdsRef.current.has(reaction.id)) {
      return;
    }
    lastReactionIdRef.current = reaction.id;
    seenReactionIdsRef.current.add(reaction.id);
    if (seenReactionIdsRef.current.size > 80) {
      const first = seenReactionIdsRef.current.values().next().value;
      if (first) seenReactionIdsRef.current.delete(first);
    }
    setVisibleReaction(reaction);
    if (reactionTimerRef.current) clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = setTimeout(() => {
      setVisibleReaction((curr) => (curr?.id === reaction.id ? null : curr));
    }, 2600);
  };

  const runSquareBySquareSteps = (
    color: LudoColor,
    tokenIdx: number,
    fromProg: number,
    toProg: number,
    onDone?: () => void
  ) => {
    const key = `${color}_${tokenIdx}`;
    localSteppingKeyRef.current = key;
    clearStepTimers();
    const STEP_MS = Math.max(85, adaptiveStepMsRef.current || 175);

    const finishSteps = () => {
      stepRafRef.current = null;
      onDone?.();
      setSteppingTokens({});
      setIsStepping(false);
      localSteppingKeyRef.current = null;
    };

    // Single-hop (leaving home yard -1 -> 0) or fallback
    if (fromProg < 0 || toProg <= fromProg) {
      setSteppingTokens({ [key]: toProg });
      setIsStepping(true);
      if (!isLudoSoundMutedRef.current) {
        sounds.playLudoStep(1);
      }
      if (typeof requestAnimationFrame === 'function') {
        let prevTs = performance.now();
        let elapsed = 0;
        const tickSingle = (now: number) => {
          const dt = Math.min(48, Math.max(0, now - prevTs));
          prevTs = now;
          elapsed += dt;
          if (elapsed >= STEP_MS) {
            finishSteps();
            return;
          }
          stepRafRef.current = requestAnimationFrame(tickSingle);
        };
        stepRafRef.current = requestAnimationFrame(tickSingle);
      } else {
        const t = setTimeout(finishSteps, STEP_MS);
        stepTimersRef.current.push(t);
      }
      return;
    }

    const totalSteps = toProg - fromProg;
    setIsStepping(true);

    if (typeof requestAnimationFrame !== 'function') {
      for (let s = 1; s <= totalSteps; s++) {
        const targetStep = fromProg + s;
        const delayMs = s === 1 ? 16 : (s - 1) * STEP_MS + 16;
        const t = setTimeout(() => {
          setSteppingTokens({ [key]: targetStep });
          if (!isLudoSoundMutedRef.current) {
            sounds.playLudoStep(s);
          }
        }, delayMs);
        stepTimersRef.current.push(t);
      }
      const endT = setTimeout(finishSteps, totalSteps * STEP_MS + 36);
      stepTimersRef.current.push(endT);
      return;
    }

    let currentStep = 1;
    setSteppingTokens({ [key]: fromProg + 1 });
    if (!isLudoSoundMutedRef.current) {
      sounds.playLudoStep(1);
    }

    let prevTs = performance.now();
    let accumMs = 0;
    const tick = (now: number) => {
      const dt = Math.min(48, Math.max(0, now - prevTs));
      prevTs = now;
      accumMs += dt;

      if (currentStep < totalSteps) {
        if (accumMs >= STEP_MS) {
          accumMs -= STEP_MS;
          currentStep += 1;
          setSteppingTokens({ [key]: fromProg + currentStep });
          if (!isLudoSoundMutedRef.current) {
            sounds.playLudoStep(currentStep);
          }
        }
        stepRafRef.current = requestAnimationFrame(tick);
        return;
      }

      // Allow final tile transform to settle smoothly before committing turn
      if (accumMs >= STEP_MS * 0.85) {
        finishSteps();
        return;
      }
      stepRafRef.current = requestAnimationFrame(tick);
    };

    stepRafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    prevCommittedTokensRef.current = null;
    lastRemoteSteppedKeyRef.current = '';
  }, [onlineHostRef?.hostId, onlineHostRef?.matchId]);

  useEffect(() => {
    if (matchMode !== 'online' || !onlineHostRef?.matchId || !onlineHostRef?.hostId) return;
    const matchId = onlineHostRef.matchId;
    const hostId = onlineHostRef.hostId;
    const unsubSync = subscribeToLudoLiveEvents(hostId, matchId, ({ event, patch }) => {
      if (!event || event.actorId === currentUser.id) return;
      if (event.type === 'dice_rolling') {
        setIsRolling(true);
        if (!isLudoSoundMutedRef.current) sounds.playDiceRoll();
        if (remoteRollTimeoutRef.current) clearTimeout(remoteRollTimeoutRef.current);
        remoteRollTimeoutRef.current = setTimeout(() => {
          setIsRolling(false);
        }, 700);
        return;
      }
      if (event.type === 'dice_result') {
        if (remoteRollTimeoutRef.current) {
          clearTimeout(remoteRollTimeoutRef.current);
          remoteRollTimeoutRef.current = null;
        }
        setIsRolling(false);
        if (patch) {
          setActiveMatch((prev) => (prev ? { ...prev, ...patch } : prev));
        }
        return;
      }
      if (event.type === 'token_move_start') {
        const { color, tokenIdx, fromProg, toProg } = event as {
          color: LudoColor;
          tokenIdx: number;
          fromProg: number;
          toProg: number;
        };
        if (!color || typeof tokenIdx !== 'number' || typeof fromProg !== 'number' || typeof toProg !== 'number') {
          return;
        }
        const sig = `${color}_${tokenIdx}_${fromProg}_${toProg}`;
        lastRemoteSteppedKeyRef.current = `${sig}|${Date.now()}`;
        runSquareBySquareSteps(color, tokenIdx, fromProg, toProg, () => {
          if (toProg >= 0 && toProg <= 50) {
            const gIdx = getGlobalTrackIndex(color, toProg);
            if (gIdx !== null && SAFE_TRACK_INDICES.has(gIdx)) {
              triggerTransientAman(color, tokenIdx);
            }
          }
        });
        return;
      }
      if (event.type === 'match_patch' && patch) {
        if (patch.tokens) {
          prevCommittedTokensRef.current = patch.tokens;
        }
        setActiveMatch((prev) => (prev ? { ...prev, ...patch } : prev));
      }
    });
    return () => {
      unsubSync();
      if (remoteRollTimeoutRef.current) {
        clearTimeout(remoteRollTimeoutRef.current);
        remoteRollTimeoutRef.current = null;
      }
    };
  }, [matchMode, onlineHostRef?.hostId, onlineHostRef?.matchId, currentUser.id, reconcileEpoch]);

  useLudoMatchSubscription(onlineHostRef?.hostId, onlineHostRef?.matchId, (match) => {
    if (!match) return;

    if (match.status === 'cancelled') {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
      if (noMoveTimerRef.current) clearTimeout(noMoveTimerRef.current);
      if (remoteRollTimeoutRef.current) clearTimeout(remoteRollTimeoutRef.current);
      clearStepTimers();
      stopLudoMic();
      setIsRolling(false);
      setIsStepping(false);
      setSteppingTokens({});
      setVerifiedWinCoins(0);
      setActiveMatch(null);
      setOnlineHostRef(null);
      setShowInvitePicker(false);
      setInvitedTargetIds(new Set());

      if (match.cancelledBy !== currentUser.id) {
        const isRandomRoom = match.type === 'random' || match.matchSource === 'random_control';
        if (isRandomRoom) {
          toast.info('غادر الخصم قبل بدء اللعب — تمت إعادتك لقائمة البحث عن خصم');
          joinLudoMatchmakingQueue(currentUser, match.wager || 0, match.playerCount || 2).catch(() => {});
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('shatmasr:ludo_requeue'));
          }
        } else {
          toast.info('غادر اللاعب قبل بدء اللعب');
        }
      }
      return;
    }

    const prev = prevCommittedTokensRef.current;
    if (prev && match.tokens) {
      let remoteMoved: { color: LudoColor; tokenIdx: number; from: number; to: number } | null = null;
      (['red', 'green', 'yellow', 'blue'] as LudoColor[]).forEach((c) => {
        const pArr = prev[c] || [];
        const nArr = match.tokens[c] || [];
        for (let i = 0; i < 4; i++) {
          const fp = pArr[i];
          const tp = nArr[i];
          if (typeof fp === 'number' && typeof tp === 'number' && tp > fp && tp - fp <= 15) {
            const key = `${c}_${i}`;
            if (localSteppingKeyRef.current !== key) {
              remoteMoved = { color: c, tokenIdx: i, from: fp, to: tp };
            }
          }
        }
      });
      if (remoteMoved) {
        const rm = remoteMoved as { color: LudoColor; tokenIdx: number; from: number; to: number };
        const [lastSig, lastTsStr] = (lastRemoteSteppedKeyRef.current || '').split('|');
        const expectedSig = `${rm.color}_${rm.tokenIdx}_${rm.from}_${rm.to}`;
        const recentlyAnimatedViaSocket =
          lastSig === expectedSig && Date.now() - Number(lastTsStr || 0) < 2800;
        if (!recentlyAnimatedViaSocket) {
          runSquareBySquareSteps(rm.color, rm.tokenIdx, rm.from, rm.to, () => {
            if (rm.to >= 0 && rm.to <= 50) {
              const gIdx = getGlobalTrackIndex(rm.color, rm.to);
              if (gIdx !== null && SAFE_TRACK_INDICES.has(gIdx)) {
                triggerTransientAman(rm.color, rm.tokenIdx);
              }
            }
          });
        }
      }
    }
    prevCommittedTokensRef.current = match.tokens;

    setActiveMatch(match);
    if (match.latestReaction && Date.now() - (match.latestReaction.createdAt || 0) < 12000) {
      showFloatingReaction(match.latestReaction);
    }
  }, reconcileEpoch);

  useEffect(() => {
    if (!externalLudoMatchRef) return;
    setMatchMode('online');
    setActiveMatch((prev) => (prev?.id === externalLudoMatchRef.matchId ? prev : null));
    setOnlineHostRef(externalLudoMatchRef);
    onConsumeExternalLudoMatchRef?.();
  }, [externalLudoMatchRef, onConsumeExternalLudoMatchRef]);

  useEffect(() => {
    if (!externalQuickInviteUser || !externalQuickInviteUser.id) return;
    const target = externalQuickInviteUser;
    onConsumeExternalQuickInviteUser?.();
    startOnlineLobbyAndInvite(target, 2);
  }, [externalQuickInviteUser]);

  useEffect(() => {
    if (!externalStartRequest) return;
    const req = externalStartRequest;
    onConsumeExternalStartRequest?.();
    setPlayerCount(req.playerCount);
    setWager(req.wager);
    if (req.type === 'bot') {
      startLocalBotGame(req.playerCount, req.wager);
    } else if (req.type === 'online_lobby') {
      setInviteSearchQuery('');
      setShowInvitePicker(true);
    } else if (req.type === 'invite_user') {
      startOnlineLobbyAndInvite(req.targetUser, req.playerCount, req.wager);
    }
  }, [externalStartRequest]);

  useEffect(() => {
    if (!activeMatch || activeMatch.status !== 'finished' || !activeMatch.winnerColor) return;
    const settleKey = `${activeMatch.id}_${activeMatch.winnerColor}`;
    if (settledMatchIdRef.current === settleKey) return;
    settledMatchIdRef.current = settleKey;

    const winningSeat = activeMatch.seats.find((s) => s.color === activeMatch.winnerColor);
    const didCurrentUserWin = Boolean(
      winningSeat && winningSeat.playerType === 'human' && winningSeat.userId === currentUser.id
    );
    if (!isLudoSoundMutedRef.current) sounds.playLudoWinFanfare();
    try {
      confetti({ particleCount: didCurrentUserWin ? 130 : 85, spread: 85, origin: { y: 0.58 } });
      setTimeout(() => {
        try {
          confetti({ particleCount: 70, angle: 60, spread: 60, origin: { x: 0.1, y: 0.6 } });
          confetti({ particleCount: 70, angle: 120, spread: 60, origin: { x: 0.9, y: 0.6 } });
        } catch {}
      }, 260);
    } catch {}

    const distinctHumanIds = new Set(
      activeMatch.seats.filter((s) => s.playerType === 'human' && s.userId).map((s) => s.userId)
    );
    const isEligibleOnlineHumanMatch =
      matchMode === 'online' &&
      activeMatch.matchSource !== 'local' &&
      distinctHumanIds.size >= 2;

    if (didCurrentUserWin) {
      if (isEligibleOnlineHumanMatch && !activeMatch.coinsAwarded) {
        let cancelled = false;
        const claimServerReward = async () => {
          try {
            await pendingMatchWriteRef.current.catch(() => {});
            await new Promise((r) => setTimeout(r, 320));
            if (cancelled) return;
            const res = await claimVerifiedLudoWinCoinsApi({
              hostId: activeMatch.hostId,
              matchId: activeMatch.id,
            });
            if (cancelled) return;
            if (res.success) {
              const awarded = Number(res.awardedCoins) || 0;
              if (awarded > 0) setVerifiedWinCoins(awarded);
              if (typeof res.nextCoins === 'number') {
                coinsRef.current = res.nextCoins;
                onUpdateCoins(res.nextCoins);
              }
              if (awarded > 0 && !res.alreadyAwarded) {
                toast.success(`🏆 مبروك الفوز باللودو! تم اعتماد +${awarded.toLocaleString()} كوينز من السيرفر 🎉`);
              } else {
                toast.success('🏆 مبروك الفوز بمباراة اللودو!');
              }
            } else {
              toast.success('🏆 مبروك الفوز بمباراة اللودو!');
            }
          } catch {
            if (!cancelled) {
              toast.success('🏆 مبروك الفوز بمباراة اللودو!');
            }
          }
        };
        claimServerReward();
        return () => {
          cancelled = true;
        };
      } else {
        if (typeof activeMatch.coinsAwardedAmount === 'number' && activeMatch.coinsAwardedAmount > 0) {
          setVerifiedWinCoins(activeMatch.coinsAwardedAmount);
        }
        toast.success('🏆 مبروك الفوز بمباراة اللودو!');
      }
    } else {
      toast.info(`🏆 فاز ${winningSeat?.name || activeMatch.winnerName || 'اللاعب'} في لعبة اللودو!`);
    }
  }, [
    activeMatch?.status,
    activeMatch?.winnerColor,
    activeMatch?.id,
    activeMatch?.hostId,
    activeMatch?.matchSource,
    activeMatch?.coinsAwarded,
    activeMatch?.coinsAwardedAmount,
    matchMode,
    currentUser.id,
    onUpdateCoins,
  ]);

  const startLocalBotGame = (count: LudoPlayerCount, wagerOverride?: number) => {
    const activeWager = typeof wagerOverride === 'number' ? wagerOverride : wager;
    if (!isStrictOwner && activeWager > 0 && coinsRef.current < activeWager) {
      toast.warning(`رصيدك أقل من رهان ${activeWager} كوينز`);
      onOpenWallet();
      return;
    }
    if (!isStrictOwner && activeWager > 0) {
      onUpdateCoins(Math.max(0, coinsRef.current - activeWager));
    }
    const colors = getSeatColorsForCount(count);
    const botNames = ['بوت ذكي ⚡', 'بطل اللودو 🤖', 'نجم الطاولة 🌟'];
    const seats: LudoSeat[] = colors.map((color, idx) =>
      idx === 0
        ? {
            color,
            playerType: 'human',
            userId: currentUser.id,
            name: currentUser.name,
            avatar: currentUser.avatar || '',
            role: currentUser.role,
            vipBadge: currentUser.vipBadge,
            country: currentUser.country,
            countryFlag: currentUser.countryFlag,
            joined: true,
          }
        : {
            color,
            playerType: 'bot',
            userId: `bot_${color}`,
            name: botNames[idx - 1] || `بوت ${idx}`,
            avatar: '',
            joined: true,
          }
    );
    const match: LudoMatchState = {
      id: `ludo_local_${Date.now()}`,
      hostId: currentUser.id,
      hostName: currentUser.name,
      playerCount: count,
      wager: activeWager,
      status: 'playing',
      matchSource: 'local',
      seats,
      tokens: createInitialTokens(),
      turnIndex: 0,
      diceValue: null,
      phase: 'roll',
      consecutiveSixes: 0,
      golden7Used: false,
      lastActionText: 'بدأت المباراة! دورك لرمي النرد 🎲',
      winnerColor: null,
      finishOrder: [],
      coinsAwarded: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    settledMatchIdRef.current = '';
    autoMovedTurnKeyRef.current = '';
    setVerifiedWinCoins(0);
    setMatchMode('local');
    setOnlineHostRef(null);
    setActiveMatch(match);
    if (!isLudoSoundMutedRef.current) sounds.playCoinsReward();
  };

  const createOnlineLobby = async (
    count: LudoPlayerCount,
    wagerOverride?: number,
    customMatchId?: string,
    activateImmediately: boolean = true
  ): Promise<LudoMatchState | null> => {
    const activeWager = typeof wagerOverride === 'number' ? wagerOverride : wager;
    if (!isStrictOwner && activeWager > 0 && coinsRef.current < activeWager) {
      toast.warning(`رصيدك أقل من رهان ${activeWager} كوينز`);
      onOpenWallet();
      return null;
    }
    const colors = getSeatColorsForCount(count);
    const seats: LudoSeat[] = colors.map((color, idx) =>
      idx === 0
        ? {
            color,
            playerType: 'human',
            userId: currentUser.id,
            name: currentUser.name,
            avatar: currentUser.avatar || '',
            joined: true,
          }
        : {
            color,
            playerType: 'empty',
            userId: '',
            name: `في انتظار لاعب ${COLOR_META[color].label}`,
            avatar: '',
            joined: false,
          }
    );
    const matchId = customMatchId || `ludo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (customMatchId) {
      draftShareMatchIdRef.current = `ludo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    }
    const match: LudoMatchState = {
      id: matchId,
      roomId: matchId,
      hostId: currentUser.id,
      hostName: currentUser.name,
      playerCount: count,
      wager: activeWager,
      status: 'waiting',
      type: 'invite',
      players: [currentUser.id],
      playerNames: [currentUser.name || 'عضو شات مصر'],
      matchSource: 'invite',
      seats,
      tokens: createInitialTokens(),
      turnIndex: 0,
      diceValue: null,
      phase: 'roll',
      consecutiveSixes: 0,
      golden7Used: false,
      lastActionText: 'طاولة اللودو جاهزة • قم بدعوة اللاعبين المتصلين 🎲',
      winnerColor: null,
      finishOrder: [],
      coinsAwarded: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    if (activateImmediately) {
      settledMatchIdRef.current = '';
      setVerifiedWinCoins(0);
      setInvitedTargetIds(new Set());
      setMatchMode('online');
      setActiveMatch(match);
      setOnlineHostRef({ hostId: currentUser.id, matchId });
    }
    await createLudoMatch(match);
    return match;
  };

  const getLudoShareUrl = (): string => {
    const targetMatchId =
      activeMatch && matchMode === 'online' && activeMatch.hostId === currentUser.id
        ? activeMatch.id
        : draftShareMatchIdRef.current;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
    return `${origin}${pathname}?ludoMatch=${encodeURIComponent(targetMatchId)}&ludoHost=${encodeURIComponent(currentUser.id)}`;
  };

  const ensureShareableOnlineLobby = async (): Promise<LudoMatchState | null> => {
    if (
      activeMatch &&
      matchMode === 'online' &&
      isMatchWaiting(activeMatch.status) &&
      activeMatch.hostId === currentUser.id
    ) {
      return activeMatch;
    }
    return createOnlineLobby(playerCount, undefined, draftShareMatchIdRef.current, false);
  };

  const handleCopyInviteLink = async () => {
    const shareUrl = getLudoShareUrl();
    ensureShareableOnlineLobby().catch(() => {});
    let copied = false;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      }
    } catch {}
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = shareUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {}
    }
    if (copied) {
      toast.success('تم نسخ رابط الدعوة! يمكنك إرساله لأصدقائك للانضمام مباشرة 🎲');
    } else {
      toast.error('تعذر نسخ الرابط تلقائياً، يمكنك نسخه يدوياً');
    }
  };

  const handleNativeSocialShare = async () => {
    const shareUrl = getLudoShareUrl();
    ensureShareableOnlineLobby().catch(() => {});
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'دعوة لعب لودو في شات مصر 🎲',
          text: `انضم الآن للعب اللودو مع ${currentUser.name || 'صديقك'} في شات مصر!`,
          url: shareUrl,
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    await handleCopyInviteLink();
  };

  const startOnlineLobbyAndInvite = async (target: User, count: LudoPlayerCount = playerCount, wagerOverride?: number) => {
    const effectiveCount: LudoPlayerCount = count;
    const hasOpenLobby = Boolean(
      activeMatch &&
      matchMode === 'online' &&
      isMatchWaiting(activeMatch.status) &&
      activeMatch.hostId === currentUser.id
    );
    let lobby = hasOpenLobby
      ? activeMatch!
      : await createOnlineLobby(effectiveCount, wagerOverride, undefined, false);
    if (!lobby) return;

    const seatIdx = lobby.seats.findIndex((s, i) => i > 0 && !s.joined && !s.userId);
    const chosenSeat = seatIdx >= 0 ? lobby.seats[seatIdx] : lobby.seats[1];

    if (seatIdx >= 0) {
      const updatedSeats = lobby.seats.map((s, idx) =>
        idx === seatIdx
          ? {
              ...s,
              playerType: 'human' as const,
              userId: target.id,
              name: target.name,
              avatar: target.avatar || '',
              joined: false,
            }
          : s
      );
      const updatedPlayers = Array.from(
        new Set([...(lobby.players || [lobby.hostId]), lobby.hostId, target.id])
      );
      const updatedPlayerNames = Array.from(
        new Set([...(lobby.playerNames || [currentUser.name || 'عضو شات مصر']), currentUser.name || 'عضو شات مصر', target.name || 'لاعب'])
      );
      lobby = { ...lobby, seats: updatedSeats, players: updatedPlayers, playerNames: updatedPlayerNames };
      if (hasOpenLobby) {
        setActiveMatch(lobby);
      }
      await updateLudoMatch(lobby.hostId, lobby.id, {
        seats: updatedSeats,
        players: updatedPlayers,
        playerNames: updatedPlayerNames,
      });
    }

    await sendLudoInvite({
      matchId: lobby.id,
      hostUser: currentUser,
      targetUserId: target.id,
      targetUserName: target.name,
      seatColor: chosenSeat?.color || 'yellow',
      playerCount: lobby.playerCount,
      wager: lobby.wager,
    });

    onInviteCreatedRoom?.({ hostId: lobby.hostId, matchId: lobby.id });
    setInvitedTargetIds((prev) => new Set([...prev, target.id]));
    toast.success('تم إرسال دعوة اللودو', {
      description: hasOpenLobby
        ? `إلى ${target.name} 🎲`
        : `إلى ${target.name} — ستفتح اللعبة فور قبوله 🎲`,
    });
    if (!hasOpenLobby && fullWindow && onCloseWindow) {
      setShowInvitePicker(false);
      onCloseWindow();
    }
  };

  const fillEmptySeatsWithBotsAndStart = async () => {
    if (!activeMatch) return;
    if (!isStrictOwner && activeMatch.wager > 0 && coinsRef.current < activeMatch.wager) {
      toast.warning(`رصيدك أقل من رهان ${activeMatch.wager} كوينز`);
      onOpenWallet();
      return;
    }
    if (!isStrictOwner && activeMatch.wager > 0) {
      onUpdateCoins(Math.max(0, coinsRef.current - activeMatch.wager));
    }
    const botNames = ['بوت ذكي ⚡', 'بطل اللودو 🤖', 'نجم الطاولة 🌟'];
    let botNum = 0;
    const nextSeats = activeMatch.seats.map((s) => {
      if (s.joined) return s;
      const bName = botNames[botNum++] || `بوت ${botNum}`;
      return {
        ...s,
        playerType: 'bot' as const,
        userId: `bot_${s.color}`,
        name: bName,
        avatar: '',
        joined: true,
      };
    });
    const patch: Partial<LudoMatchState> = {
      seats: nextSeats,
      status: 'started',
      turnIndex: 0,
      phase: 'roll',
      diceValue: null,
      lastActionText: 'انطلقت المباراة! دور الأحمر لرمي النرد 🎲',
    };
    setActiveMatch({ ...activeMatch, ...patch });
    if (matchMode === 'online' && onlineHostRef) {
      await updateLudoMatch(onlineHostRef.hostId, onlineHostRef.matchId, patch);
    }
    if (!isLudoSoundMutedRef.current) sounds.playCoinsReward();
  };

  const getNextActiveTurnIndex = (
    seats: LudoSeat[],
    currentIndex: number,
    finishOrder: LudoColor[] = []
  ): number => {
    if (!seats.length) return 0;
    for (let offset = 1; offset <= seats.length; offset++) {
      const idx = (currentIndex + offset) % seats.length;
      if (!finishOrder.includes(seats[idx].color)) {
        return idx;
      }
    }
    return currentIndex;
  };

  const persistMatchPatch = (nextState: LudoMatchState, patch: Partial<LudoMatchState>) => {
    prevCommittedTokensRef.current = nextState.tokens;
    setActiveMatch(nextState);
    if (matchMode === 'online' && onlineHostRef) {
      const targetUserIds = (nextState.seats || [])
        .map((s) => s.userId)
        .filter((uid) => uid && !uid.startsWith('bot_') && uid !== currentUser.id);
      sendLudoLiveEvent(
        onlineHostRef.hostId,
        onlineHostRef.matchId,
        { type: 'match_patch', actorId: currentUser.id },
        patch,
        targetUserIds
      );
      pendingMatchWriteRef.current = updateLudoMatch(onlineHostRef.hostId, onlineHostRef.matchId, patch).catch(
        () => {}
      );
    }
  };

  const currentSeat = activeMatch?.seats[activeMatch.turnIndex] || null;
  const isCurrentSeatFinished = Boolean(
    activeMatch && currentSeat && (activeMatch.finishOrder || []).includes(currentSeat.color)
  );
  const isMyTurn = Boolean(
    activeMatch &&
      isMatchPlaying(activeMatch.status) &&
      currentSeat &&
      !isCurrentSeatFinished &&
      currentSeat.playerType === 'human' &&
      currentSeat.userId === currentUser.id
  );

  const movableTokenIndices = useMemo(() => {
    if (
      !activeMatch ||
      !isMatchPlaying(activeMatch.status) ||
      activeMatch.phase !== 'move' ||
      !activeMatch.diceValue ||
      activeMatch.diceValue === 7 ||
      !currentSeat ||
      isStepping
    ) {
      return [];
    }
    return getMovableTokenIndices(activeMatch.tokens[currentSeat.color] || [-1, -1, -1, -1], activeMatch.diceValue);
  }, [activeMatch, currentSeat, isStepping]);

  const getGolden7Capabilities = (matchSnapshot: LudoMatchState) => {
    const seat = matchSnapshot.seats[matchSnapshot.turnIndex];
    if (!seat) {
      return {
        strikeTarget: null as { seat: LudoSeat; tokenIdx: number; prog: number } | null,
        safeJumpTarget: null as { tokenIdx: number; fromProg: number; toProg: number } | null,
      };
    }

    let strikeTarget: { seat: LudoSeat; tokenIdx: number; prog: number } | null = null;
    for (const other of matchSnapshot.seats) {
      if (other.color === seat.color) continue;
      const oppArr = matchSnapshot.tokens[other.color] || [];
      for (let i = 0; i < oppArr.length; i++) {
        const p = oppArr[i];
        if (p >= 0 && p <= 50) {
          const gIdx = getGlobalTrackIndex(other.color, p);
          const isSafe = gIdx !== null && SAFE_TRACK_INDICES.has(gIdx);
          if (
            !strikeTarget ||
            (!isSafe && SAFE_TRACK_INDICES.has(getGlobalTrackIndex(strikeTarget.seat.color, strikeTarget.prog) ?? -1)) ||
            p > strikeTarget.prog
          ) {
            strikeTarget = { seat: other, tokenIdx: i, prog: p };
          }
        }
      }
    }

    const myArr = matchSnapshot.tokens[seat.color] || [];
    let safeJumpTarget: { tokenIdx: number; fromProg: number; toProg: number } | null = null;
    for (let i = 0; i < myArr.length; i++) {
      const fromProg = myArr[i];
      const toProg = findNearestSafeJumpProgress(seat.color, fromProg);
      if (toProg !== null) {
        if (!safeJumpTarget || fromProg > safeJumpTarget.fromProg) {
          safeJumpTarget = { tokenIdx: i, fromProg, toProg };
        }
      }
    }

    return { strikeTarget, safeJumpTarget };
  };

  const buildFunnyCaptureReaction = (seat: LudoSeat): { reaction: LudoReaction; boardLabel: string } => {
    const pick =
      FUNNY_LUDO_CAPTURE_REACTIONS[Math.floor(Math.random() * FUNNY_LUDO_CAPTURE_REACTIONS.length)] ||
      FUNNY_LUDO_CAPTURE_REACTIONS[0];
    const now = Date.now();
    return {
      boardLabel: pick.boardLabel,
      reaction: {
        id: `cap_${now}_${seat.color}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: seat.userId || `seat_${seat.color}`,
        senderName: seat.name,
        color: seat.color,
        emoji: pick.emoji,
        label: pick.chatLabel,
        createdAt: now,
      },
    };
  };

  const executeGolden7StrikeOpponent = (matchSnapshot: LudoMatchState) => {
    if (isStepping || !isMatchPlaying(matchSnapshot.status) || matchSnapshot.diceValue !== 7) return;
    const seat = matchSnapshot.seats[matchSnapshot.turnIndex];
    if (!seat) return;
    const { strikeTarget } = getGolden7Capabilities(matchSnapshot);
    if (!strikeTarget) return;

    const oppTokens = [...(matchSnapshot.tokens[strikeTarget.seat.color] || [-1, -1, -1, -1])];
    oppTokens[strikeTarget.tokenIdx] = -1;
    const nextTokens: Record<LudoColor, number[]> = {
      ...matchSnapshot.tokens,
      [strikeTarget.seat.color]: oppTokens,
    };

    const coords = getTokenBoardCoords(strikeTarget.seat.color, strikeTarget.prog, strikeTarget.tokenIdx);
    const funnyCapture = buildFunnyCaptureReaction(seat);
    if (!isLudoSoundMutedRef.current) sounds.playLudoCapture();
    triggerBoardBurst(coords[0], coords[1], `⚔️ ${funnyCapture.boardLabel}`, 'capture');
    showFloatingReaction(funnyCapture.reaction);

    const patch: Partial<LudoMatchState> = {
      tokens: nextTokens,
      turnIndex: matchSnapshot.turnIndex,
      phase: 'roll',
      diceValue: null,
      consecutiveSixes: 0,
      golden7Used: true,
      latestReaction: funnyCapture.reaction,
      lastActionText: `⚔️ استخدم ${seat.name} الرقم الذهبي 7 وقتل حجر ${strikeTarget.seat.name}! ${funnyCapture.reaction.emoji} (دور إضافي)`,
    };
    persistMatchPatch({ ...matchSnapshot, ...patch }, patch);
  };

  const executeGolden7SafeJump = (matchSnapshot: LudoMatchState) => {
    if (isStepping || !isMatchPlaying(matchSnapshot.status) || matchSnapshot.diceValue !== 7) return;
    const seat = matchSnapshot.seats[matchSnapshot.turnIndex];
    if (!seat) return;
    const { safeJumpTarget } = getGolden7Capabilities(matchSnapshot);
    if (!safeJumpTarget) return;

    const color = seat.color;
    const myTokens = [...(matchSnapshot.tokens[color] || [-1, -1, -1, -1])];
    if (matchMode === 'online' && onlineHostRef) {
      const targetUserIds = (matchSnapshot.seats || [])
        .map((s) => s.userId)
        .filter((uid) => uid && !uid.startsWith('bot_') && uid !== currentUser.id);
      sendLudoLiveEvent(
        onlineHostRef.hostId,
        onlineHostRef.matchId,
        {
          type: 'token_move_start',
          actorId: currentUser.id,
          color,
          tokenIdx: safeJumpTarget.tokenIdx,
          fromProg: safeJumpTarget.fromProg,
          toProg: safeJumpTarget.toProg,
        },
        undefined,
        targetUserIds
      );
    }
    runSquareBySquareSteps(color, safeJumpTarget.tokenIdx, safeJumpTarget.fromProg, safeJumpTarget.toProg, () => {
      myTokens[safeJumpTarget.tokenIdx] = safeJumpTarget.toProg;
      triggerTransientAman(color, safeJumpTarget.tokenIdx);
      const nextTokens: Record<LudoColor, number[]> = {
        ...matchSnapshot.tokens,
        [color]: myTokens,
      };
      const nextTurnIndex = getNextActiveTurnIndex(
        matchSnapshot.seats,
        matchSnapshot.turnIndex,
        matchSnapshot.finishOrder || []
      );
      const nextSeat = matchSnapshot.seats[nextTurnIndex];
      const patch: Partial<LudoMatchState> = {
        tokens: nextTokens,
        turnIndex: nextTurnIndex,
        phase: 'roll',
        diceValue: null,
        consecutiveSixes: 0,
        golden7Used: true,
        lastActionText: `🛡️ قفز ${seat.name} بالرقم الذهبي 7 إلى أقرب خانة أمان • الدور لـ ${nextSeat?.name}`,
      };
      persistMatchPatch({ ...matchSnapshot, ...patch }, patch);
    });
  };

  const executeTokenMove = (matchSnapshot: LudoMatchState, tokenIdx: number) => {
    if (isStepping) return;
    const seat = matchSnapshot.seats[matchSnapshot.turnIndex];
    const dice = matchSnapshot.diceValue;
    if (!seat || !dice || dice === 7) return;
    const color = seat.color;
    const myTokens = [...(matchSnapshot.tokens[color] || [-1, -1, -1, -1])];
    const curProg = myTokens[tokenIdx];
    const nextProg = curProg === -1 ? 0 : curProg + dice;
    if (nextProg > 56) return;

    if (matchMode === 'online' && onlineHostRef) {
      const targetUserIds = (matchSnapshot.seats || [])
        .map((s) => s.userId)
        .filter((uid) => uid && !uid.startsWith('bot_') && uid !== currentUser.id);
      sendLudoLiveEvent(
        onlineHostRef.hostId,
        onlineHostRef.matchId,
        {
          type: 'token_move_start',
          actorId: currentUser.id,
          color,
          tokenIdx,
          fromProg: curProg,
          toProg: nextProg,
        },
        undefined,
        targetUserIds
      );
    }

    runSquareBySquareSteps(color, tokenIdx, curProg, nextProg, () => {
      myTokens[tokenIdx] = nextProg;
      const nextTokens: Record<LudoColor, number[]> = {
        ...matchSnapshot.tokens,
        [color]: myTokens,
      };

      const targetCoords = getTokenBoardCoords(color, nextProg, tokenIdx);
      const landedOnSafeStar =
        nextProg >= 0 &&
        nextProg <= 50 &&
        SAFE_TRACK_INDICES.has(getGlobalTrackIndex(color, nextProg)!);

      let capturedOpponent = false;
      let captureText = '';
      if (nextProg >= 0 && nextProg <= 50) {
        const targetGlobal = getGlobalTrackIndex(color, nextProg)!;
        if (!SAFE_TRACK_INDICES.has(targetGlobal)) {
          for (const otherSeat of matchSnapshot.seats) {
            if (otherSeat.color === color) continue;
            const oppTokens = [...(nextTokens[otherSeat.color] || [-1, -1, -1, -1])];
            let oppHit = false;
            oppTokens.forEach((op, oi) => {
              if (op >= 0 && op <= 50 && getGlobalTrackIndex(otherSeat.color, op) === targetGlobal) {
                oppTokens[oi] = -1;
                oppHit = true;
              }
            });
            if (oppHit) {
              nextTokens[otherSeat.color] = oppTokens;
              capturedOpponent = true;
              captureText = `🔥 أكل ${seat.name} حجر ${otherSeat.name}!`;
            }
          }
        }
      }

      const reachedGoal = nextProg === 56;
      const didWin = myTokens.every((p) => p === 56);
      const funnyCapture = capturedOpponent ? buildFunnyCaptureReaction(seat) : null;

      if (reachedGoal) {
        if (!isLudoSoundMutedRef.current) sounds.playLudoHomeEntry();
        triggerBoardBurst(7, 7, '🎯 وصل للبيت!', 'home');
      } else if (capturedOpponent && funnyCapture) {
        if (!isLudoSoundMutedRef.current) sounds.playLudoCapture();
        triggerBoardBurst(targetCoords[0], targetCoords[1], funnyCapture.boardLabel, 'capture');
        showFloatingReaction(funnyCapture.reaction);
      } else if (landedOnSafeStar) {
        if (!isLudoSoundMutedRef.current) sounds.playLudoStarLand();
        triggerTransientAman(color, tokenIdx);
      }

      if (didWin) {
        const prevOrder = Array.isArray(matchSnapshot.finishOrder) ? matchSnapshot.finishOrder : [];
        const nextFinishOrder: LudoColor[] = prevOrder.includes(color) ? [...prevOrder] : [...prevOrder, color];
        const unfinishedSeats = matchSnapshot.seats.filter((s) => !nextFinishOrder.includes(s.color));

        if (unfinishedSeats.length <= 1) {
          const finalOrder =
            unfinishedSeats.length === 1
              ? [...nextFinishOrder, unfinishedSeats[0].color]
              : nextFinishOrder;
          const firstColor = finalOrder[0] || color;
          const firstSeat = matchSnapshot.seats.find((s) => s.color === firstColor) || seat;
          const patch: Partial<LudoMatchState> = {
            tokens: nextTokens,
            finishOrder: finalOrder,
            status: 'finished',
            winnerColor: firstColor,
            winnerName: firstSeat.name,
            diceValue: null,
            phase: 'roll',
            ...(funnyCapture ? { latestReaction: funnyCapture.reaction } : {}),
            lastActionText: `🏆 انتهت المباراة! المركز الأول: ${firstSeat.name}`,
          };
          persistMatchPatch({ ...matchSnapshot, ...patch }, patch);
          return;
        }

        const rankPos = nextFinishOrder.length;
        const firstColor = nextFinishOrder[0] || color;
        const firstSeat = matchSnapshot.seats.find((s) => s.color === firstColor) || seat;
        const nextTurnIndex = getNextActiveTurnIndex(matchSnapshot.seats, matchSnapshot.turnIndex, nextFinishOrder);
        const nextSeat = matchSnapshot.seats[nextTurnIndex];
        if (!isLudoSoundMutedRef.current) sounds.playLudoWinFanfare();
        try {
          confetti({ particleCount: 75, spread: 70, origin: { y: 0.58 } });
        } catch {}

        const patch: Partial<LudoMatchState> = {
          tokens: nextTokens,
          finishOrder: nextFinishOrder,
          winnerColor: firstColor,
          winnerName: firstSeat.name,
          turnIndex: nextTurnIndex,
          phase: 'roll',
          diceValue: null,
          consecutiveSixes: 0,
          ...(funnyCapture ? { latestReaction: funnyCapture.reaction } : {}),
          lastActionText: `🏅 أنهى ${seat.name} في المركز #${rankPos}! تستمر المنافسة • الدور لـ ${nextSeat?.name}`,
        };
        persistMatchPatch({ ...matchSnapshot, ...patch }, patch);
        return;
      }

      const bonusTurn = dice === 6 || capturedOpponent || reachedGoal;
      const nextTurnIndex = bonusTurn
        ? matchSnapshot.turnIndex
        : getNextActiveTurnIndex(matchSnapshot.seats, matchSnapshot.turnIndex, matchSnapshot.finishOrder || []);
      const nextSeat = matchSnapshot.seats[nextTurnIndex];

      const actionMsg = captureText
        ? `${captureText} ${funnyCapture ? funnyCapture.reaction.label : ''} (دور إضافي!)`
        : reachedGoal
        ? `🎯 وصل حجر ${seat.name} للبيت! (دور إضافي)`
        : landedOnSafeStar
        ? `🛡️ توقف ${seat.name} في خانة أمان`
        : bonusTurn
        ? `🎲 ${seat.name} حصل على 6 ويلعب مرة أخرى!`
        : `حرّك ${seat.name} خطواته • الدور الآن لـ ${nextSeat?.name}`;

      const patch: Partial<LudoMatchState> = {
        tokens: nextTokens,
        turnIndex: nextTurnIndex,
        phase: 'roll',
        diceValue: null,
        consecutiveSixes: dice === 6 ? matchSnapshot.consecutiveSixes : 0,
        ...(funnyCapture ? { latestReaction: funnyCapture.reaction } : {}),
        lastActionText: actionMsg,
      };
      persistMatchPatch({ ...matchSnapshot, ...patch }, patch);
    });
  };

  const performDiceRoll = (matchSnapshot: LudoMatchState) => {
    if (isRolling || isStepping || !isMatchPlaying(matchSnapshot.status) || matchSnapshot.phase !== 'roll') return;
    const seat = matchSnapshot.seats[matchSnapshot.turnIndex];
    if (!seat || (matchSnapshot.finishOrder || []).includes(seat.color)) return;

    setIsRolling(true);
    if (!isLudoSoundMutedRef.current) sounds.playDiceRoll();
    const targetUserIds =
      matchMode === 'online' && onlineHostRef
        ? (matchSnapshot.seats || [])
            .map((s) => s.userId)
            .filter((uid) => uid && !uid.startsWith('bot_') && uid !== currentUser.id)
        : [];
    if (matchMode === 'online' && onlineHostRef) {
      sendLudoLiveEvent(
        onlineHostRef.hostId,
        onlineHostRef.matchId,
        { type: 'dice_rolling', actorId: currentUser.id, seatColor: seat.color },
        undefined,
        targetUserIds
      );
    }
    setTimeout(() => {
      setIsRolling(false);
      const golden7Caps = getGolden7Capabilities(matchSnapshot);
      const canUseGolden7 = !matchSnapshot.golden7Used && Boolean(golden7Caps.strikeTarget || golden7Caps.safeJumpTarget);
      const isRareGolden7 = canUseGolden7 && Math.random() < 0.025;
      const rolled = isRareGolden7 ? 7 : Math.floor(Math.random() * 6) + 1;

      if (rolled === 7) {
        if (!isLudoSoundMutedRef.current) sounds.playLudoWinFanfare();
        try {
          confetti({
            particleCount: 55,
            spread: 72,
            origin: { y: 0.56 },
            colors: ['#fde047', '#f59e0b', '#fbbf24', '#ffffff'],
          });
        } catch {}
        if (seat.userId === currentUser.id) {
          toast.success('✨ ظهر الرقم الذهبي النادر 7! اختر (قتل الخصم) أو (أقرب مكان أمان) أسفل اللوحة ✨');
        }
        const goldenPatch: Partial<LudoMatchState> = {
          diceValue: 7,
          phase: 'move',
          consecutiveSixes: 0,
          golden7Used: true,
          lastActionText: `✨ الرقم الذهبي 7 لـ ${seat.name}! اختر الميزة الخاصة أسفل اللوحة`,
        };
        const goldenState: LudoMatchState = {
          ...matchSnapshot,
          ...goldenPatch,
        };
        if (matchMode === 'online' && onlineHostRef) {
          sendLudoLiveEvent(
            onlineHostRef.hostId,
            onlineHostRef.matchId,
            { type: 'dice_result', actorId: currentUser.id, seatColor: seat.color, diceValue: 7 },
            goldenPatch,
            targetUserIds
          );
        }
        persistMatchPatch(goldenState, goldenPatch);
        return;
      }

      const nextSixes = rolled === 6 ? (matchSnapshot.consecutiveSixes || 0) + 1 : 0;

      if (nextSixes >= 3) {
        const nextTurn = getNextActiveTurnIndex(
          matchSnapshot.seats,
          matchSnapshot.turnIndex,
          matchSnapshot.finishOrder || []
        );
        const nextSeat = matchSnapshot.seats[nextTurn];
        const patch: Partial<LudoMatchState> = {
          diceValue: 6,
          phase: 'roll',
          consecutiveSixes: 0,
          turnIndex: nextTurn,
          lastActionText: `⚠️ ثلاث ستات متتالية لـ ${seat.name}! انتقل الدور إلى ${nextSeat?.name}`,
        };
        if (matchMode === 'online' && onlineHostRef) {
          sendLudoLiveEvent(
            onlineHostRef.hostId,
            onlineHostRef.matchId,
            { type: 'dice_result', actorId: currentUser.id, seatColor: seat.color, diceValue: 6 },
            patch,
            targetUserIds
          );
        }
        persistMatchPatch({ ...matchSnapshot, ...patch }, patch);
        return;
      }

      const legal = getMovableTokenIndices(matchSnapshot.tokens[seat.color] || [-1, -1, -1, -1], rolled);
      if (legal.length === 0) {
        const noMovePatch: Partial<LudoMatchState> = {
          diceValue: rolled,
          phase: 'move',
          consecutiveSixes: nextSixes,
          lastActionText: `🎲 رمى ${seat.name} (${rolled}) — لا توجد حركة متاحة`,
        };
        const rolledState: LudoMatchState = {
          ...matchSnapshot,
          ...noMovePatch,
        };
        if (matchMode === 'online' && onlineHostRef) {
          sendLudoLiveEvent(
            onlineHostRef.hostId,
            onlineHostRef.matchId,
            { type: 'dice_result', actorId: currentUser.id, seatColor: seat.color, diceValue: rolled },
            noMovePatch,
            targetUserIds
          );
        }
        persistMatchPatch(rolledState, noMovePatch);
        if (noMoveTimerRef.current) clearTimeout(noMoveTimerRef.current);
        noMoveTimerRef.current = setTimeout(() => {
          const nextTurn = getNextActiveTurnIndex(
            matchSnapshot.seats,
            matchSnapshot.turnIndex,
            matchSnapshot.finishOrder || []
          );
          const nextSeat = matchSnapshot.seats[nextTurn];
          const passPatch: Partial<LudoMatchState> = {
            turnIndex: nextTurn,
            phase: 'roll',
            diceValue: null,
            consecutiveSixes: 0,
            lastActionText: `انتقل الدور إلى ${nextSeat?.name} 🎲`,
          };
          persistMatchPatch({ ...rolledState, ...passPatch }, passPatch);
        }, 460);
        return;
      }

      const seatArr = matchSnapshot.tokens[seat.color] || [-1, -1, -1, -1];
      const allLegalIdenticalPos =
        legal.length > 0 &&
        legal.every((idx) => (seatArr[idx] ?? -1) === (seatArr[legal[0]] ?? -1));
      const isSingleHumanAutoMove =
        seat.playerType === 'human' &&
        seat.userId === currentUser.id &&
        allLegalIdenticalPos;

      const movePatch: Partial<LudoMatchState> = {
        diceValue: rolled,
        phase: 'move',
        consecutiveSixes: nextSixes,
        lastActionText: isSingleHumanAutoMove
          ? `🎲 حصل ${seat.name} على ${rolled} — تحريك تلقائي للحجر المتاح`
          : `🎲 حصل ${seat.name} على ${rolled}! اختر حجراً للتحريك`,
      };
      const moveState: LudoMatchState = {
        ...matchSnapshot,
        ...movePatch,
      };
      if (matchMode === 'online' && onlineHostRef) {
        sendLudoLiveEvent(
          onlineHostRef.hostId,
          onlineHostRef.matchId,
          { type: 'dice_result', actorId: currentUser.id, seatColor: seat.color, diceValue: rolled },
          movePatch,
          targetUserIds
        );
      }
      persistMatchPatch(moveState, movePatch);
    }, 360);
  };

  useEffect(() => {
    if (!activeMatch || !isMatchPlaying(activeMatch.status) || activeMatch.phase !== 'move') return;
    if (!isMyTurn || isStepping || isRolling) return;
    if (!activeMatch.diceValue || activeMatch.diceValue === 7) return;
    if (movableTokenIndices.length === 0) return;

    const curSeat = activeMatch.seats[activeMatch.turnIndex];
    const curTokens = curSeat ? (activeMatch.tokens[curSeat.color] || [-1, -1, -1, -1]) : [-1, -1, -1, -1];
    const allMovableSamePos = movableTokenIndices.every(
      (idx) => (curTokens[idx] ?? -1) === (curTokens[movableTokenIndices[0]] ?? -1)
    );
    if (!allMovableSamePos) return;

    const autoKey = `${activeMatch.id}_${activeMatch.turnIndex}_${activeMatch.diceValue}_${activeMatch.updatedAt}`;
    if (autoMovedTurnKeyRef.current === autoKey) return;
    autoMovedTurnKeyRef.current = autoKey;

    const targetTokenIdx = movableTokenIndices[0];
    const t = setTimeout(() => {
      executeTokenMove(activeMatch, targetTokenIdx);
    }, 200);
    return () => clearTimeout(t);
  }, [activeMatch, isMyTurn, isStepping, isRolling, movableTokenIndices]);

  useEffect(() => {
    if (!activeMatch || !isMatchPlaying(activeMatch.status) || isStepping || isRolling) return;
    if (matchMode === 'online' && activeMatch.hostId !== currentUser.id) return;
    const seat = activeMatch.seats[activeMatch.turnIndex];
    if (!seat) return;
    if ((activeMatch.finishOrder || []).includes(seat.color)) {
      const nextTurn = getNextActiveTurnIndex(
        activeMatch.seats,
        activeMatch.turnIndex,
        activeMatch.finishOrder || []
      );
      if (nextTurn !== activeMatch.turnIndex) {
        const patch: Partial<LudoMatchState> = {
          turnIndex: nextTurn,
          phase: 'roll',
          diceValue: null,
          consecutiveSixes: 0,
        };
        persistMatchPatch({ ...activeMatch, ...patch }, patch);
      }
      return;
    }
    if (seat.playerType !== 'bot') return;

    if (botTimerRef.current) clearTimeout(botTimerRef.current);
    if (golden7BotTimerRef.current) clearTimeout(golden7BotTimerRef.current);

    if (activeMatch.phase === 'roll') {
      botTimerRef.current = setTimeout(() => {
        performDiceRoll(activeMatch);
      }, 340);
    } else if (activeMatch.phase === 'move' && activeMatch.diceValue === 7) {
      const caps = getGolden7Capabilities(activeMatch);
      golden7BotTimerRef.current = setTimeout(() => {
        if (caps.strikeTarget) {
          executeGolden7StrikeOpponent(activeMatch);
        } else if (caps.safeJumpTarget) {
          executeGolden7SafeJump(activeMatch);
        }
      }, 520);
    } else if (activeMatch.phase === 'move' && activeMatch.diceValue) {
      const legal = getMovableTokenIndices(activeMatch.tokens[seat.color] || [-1, -1, -1, -1], activeMatch.diceValue);
      if (legal.length > 0) {
        botTimerRef.current = setTimeout(() => {
          const activeColors = activeMatch.seats.map((s) => s.color);
          const chosen = pickBestBotMove(seat.color, activeMatch.tokens, activeColors, activeMatch.diceValue!);
          if (chosen >= 0) executeTokenMove(activeMatch, chosen);
        }, 300);
      }
    }
    return () => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
      if (golden7BotTimerRef.current) clearTimeout(golden7BotTimerRef.current);
    };
  }, [activeMatch, matchMode, currentUser.id, isStepping, isRolling]);

  // 60-second active turn countdown + automatic turn skip on timeout (with clean cleanup)
  useEffect(() => {
    if (!activeMatch || !isMatchPlaying(activeMatch.status)) {
      setTurnSecondsLeft(LUDO_TURN_SECONDS);
      return;
    }
    const turnKey = `${activeMatch.id}_${activeMatch.turnIndex}_${activeMatch.phase}_${activeMatch.diceValue ?? 'roll'}_${activeMatch.updatedAt}`;
    const startedAt = Date.now();
    setTurnSecondsLeft(LUDO_TURN_SECONDS);

    const interval = setInterval(() => {
      if (isStepping || isRolling) return;
      const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
      const remaining = Math.max(0, LUDO_TURN_SECONDS - elapsedSec);
      setTurnSecondsLeft(remaining);

      if (remaining <= 0 && timedOutTurnKeyRef.current !== turnKey) {
        const seat = activeMatch.seats[activeMatch.turnIndex];
        const canSkip =
          matchMode === 'local' ||
          seat?.userId === currentUser.id ||
          activeMatch.hostId === currentUser.id;
        if (!canSkip) return;
        timedOutTurnKeyRef.current = turnKey;
        const nextTurn = getNextActiveTurnIndex(
          activeMatch.seats,
          activeMatch.turnIndex,
          activeMatch.finishOrder || []
        );
        const nextSeat = activeMatch.seats[nextTurn];
        const patch: Partial<LudoMatchState> = {
          turnIndex: nextTurn,
          phase: 'roll',
          diceValue: null,
          consecutiveSixes: 0,
          lastActionText: `⏱️ انتهى وقت ${seat?.name || 'اللاعب'} — انتقل الدور إلى ${nextSeat?.name || 'اللاعب التالي'}`,
        };
        persistMatchPatch({ ...activeMatch, ...patch }, patch);
      }
    }, 250);

    return () => {
      clearInterval(interval);
    };
  }, [
    activeMatch?.id,
    activeMatch?.status,
    activeMatch?.turnIndex,
    activeMatch?.phase,
    activeMatch?.diceValue,
    activeMatch?.updatedAt,
    matchMode,
    currentUser.id,
    isStepping,
    isRolling,
  ]);

  const handleSendEmotion = (emoji: string, label: string) => {
    if (!activeMatch) return;
    const now = Date.now();
    if (now - lastReactionSentAtRef.current < 450) return;
    lastReactionSentAtRef.current = now;
    const mySeat = activeMatch.seats.find((s) => s.userId === currentUser.id) || activeMatch.seats[0];
    const reaction: LudoReaction = {
      id: `react_${now}_${currentUser.id.slice(0, 4)}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: currentUser.id,
      senderName: currentUser.name,
      color: mySeat?.color || 'red',
      emoji,
      label,
      createdAt: now,
    };
    showFloatingReaction(reaction);
    if (!isLudoSoundMutedRef.current) sounds.playMessageSent();
    if (matchMode === 'online' && onlineHostRef) {
      sendLudoReaction(onlineHostRef.hostId, onlineHostRef.matchId, reaction).catch(() => {});
    }
  };

  const handleExitMatch = () => {
    if (matchMode === 'online' && activeMatch && activeMatch.status !== 'finished' && activeMatch.status !== 'cancelled') {
      const allTokensInYard = (activeMatch.seats || []).every((s) =>
        (activeMatch.tokens?.[s.color] || []).every((p) => p === -1)
      );
      const isBeforePlayStart =
        isMatchWaiting(activeMatch.status) ||
        (isMatchPlaying(activeMatch.status) &&
          activeMatch.diceValue === null &&
          activeMatch.turnIndex === 0 &&
          allTokensInYard);
      if (isBeforePlayStart) {
        cancelLudoRoomBeforeStart(activeMatch.id, activeMatch.hostId, currentUser.id).catch(() => {});
      }
    } else if (matchMode === 'online' && onlineHostRef && !activeMatch) {
      cancelLudoRoomBeforeStart(onlineHostRef.matchId, onlineHostRef.hostId, currentUser.id).catch(() => {});
    }
    if (botTimerRef.current) clearTimeout(botTimerRef.current);
    if (noMoveTimerRef.current) clearTimeout(noMoveTimerRef.current);
    if (remoteRollTimeoutRef.current) clearTimeout(remoteRollTimeoutRef.current);
    Object.values(transientAmanTimersRef.current).forEach((t) => clearTimeout(t));
    transientAmanTimersRef.current = {};
    setTransientAmanKeys({});
    clearStepTimers();
    stopLudoMic();
    setIsRolling(false);
    setIsStepping(false);
    setSteppingTokens({});
    setVerifiedWinCoins(0);
    setActiveMatch(null);
    setOnlineHostRef(null);
    setShowInvitePicker(false);
    setInvitedTargetIds(new Set());
  };

  const availableOnlineUsers = useMemo(
    () => allOnlineUsers.filter((u) => u.id && u.id !== currentUser.id),
    [allOnlineUsers, currentUser.id]
  );

  const mySeatColor = useMemo<LudoColor>(() => {
    if (!activeMatch) return 'yellow';
    const found = activeMatch.seats.find((s) => s.userId === currentUser.id);
    return found?.color || 'yellow';
  }, [activeMatch, currentUser.id]);

  const boardRotSteps = useMemo<0 | 1 | 2 | 3>(() => {
    const idx = CLOCKWISE_COLORS.indexOf(mySeatColor);
    return (((2 - idx + 4) % 4) as 0 | 1 | 2 | 3);
  }, [mySeatColor]);

  const positionedTokens = useMemo(() => {
    if (!activeMatch) return [];
    const list: Array<{
      color: LudoColor;
      tokenIdx: number;
      progress: number;
      row: number;
      col: number;
      isMovable: boolean;
      isStepActive: boolean;
      isInactiveSeat: boolean;
      isOnSafeStar: boolean;
      avatar?: string;
      isBot?: boolean;
      key: string;
    }> = [];

    const seatByColor = new Map<LudoColor, LudoSeat>();
    activeMatch.seats.forEach((s) => seatByColor.set(s.color, s));

    const activeColors = new Set(activeMatch.seats.map((s) => s.color));
    const currentTurnColor = activeMatch.seats[activeMatch.turnIndex]?.color;

    (['red', 'green', 'yellow', 'blue'] as LudoColor[]).forEach((color) => {
      const isInactive = !activeColors.has(color);
      const seat = seatByColor.get(color);
      const resolvedAvatar =
        seat && seat.playerType === 'human'
          ? seat.avatar ||
            (seat.userId === currentUser.id
              ? currentUser.avatar
              : allOnlineUsers.find((u) => u.id === seat.userId)?.avatar) ||
            ''
          : '';
      const arr = isInactive ? [-1, -1, -1, -1] : (activeMatch.tokens[color] || [-1, -1, -1, -1]);
      arr.forEach((committedProg, tokenIdx) => {
        const key = `${color}_${tokenIdx}`;
        const stepProg = isInactive ? undefined : steppingTokens[key];
        const progress = typeof stepProg === 'number' ? stepProg : committedProg;
        const [rawRow, rawCol] = getTokenBoardCoords(color, progress, tokenIdx);
        const [row, col] = rotateCoords(rawRow, rawCol, boardRotSteps);
        const globalTrackIdx =
          !isInactive && progress >= 0 && progress <= 50 ? getGlobalTrackIndex(color, progress) : null;
        const isOnSafeStar = globalTrackIdx !== null && SAFE_TRACK_INDICES.has(globalTrackIdx);
        const isMovable =
          !isInactive &&
          isMyTurn &&
          activeMatch.phase === 'move' &&
          color === currentTurnColor &&
          movableTokenIndices.includes(tokenIdx);
        list.push({
          color,
          tokenIdx,
          progress,
          row,
          col,
          isMovable,
          isStepActive: typeof stepProg === 'number',
          isInactiveSeat: isInactive,
          isOnSafeStar,
          avatar: resolvedAvatar,
          isBot: seat?.playerType === 'bot',
          key,
        });
      });
    });

    const coordGroups = new Map<string, typeof list>();
    list.forEach((t) => {
      const k = `${t.row.toFixed(2)}_${t.col.toFixed(2)}`;
      const g = coordGroups.get(k) || [];
      g.push(t);
      coordGroups.set(k, g);
    });

    return list.map((t) => {
      const k = `${t.row.toFixed(2)}_${t.col.toFixed(2)}`;
      const g = coordGroups.get(k) || [t];
      const idxInGroup = g.indexOf(t);
      const count = g.length;
      let offsetX = 0;
      let offsetY = 0;
      if (count > 1) {
        const angle = (idxInGroup / count) * Math.PI * 2;
        offsetX = Math.cos(angle) * 0.14;
        offsetY = Math.sin(angle) * 0.14;
      }
      return { ...t, renderRow: t.row + offsetY, renderCol: t.col + offsetX, stackCount: count };
    });
  }, [activeMatch, steppingTokens, isMyTurn, movableTokenIndices, boardRotSteps, currentUser.id, currentUser.avatar, allOnlineUsers]);

  const exitConfirmModal = exitConfirmMode && (
    <div
      dir="rtl"
      onClick={(e) => {
        e.stopPropagation();
        setExitConfirmMode(null);
      }}
      className="fixed inset-0 z-[390] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="تأكيد الخروج من اللعبة"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                تأكيد الخروج من اللعبة
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                هل تريد الخروج من اللعبة فعلاً؟
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExitConfirmMode(null)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const mode = exitConfirmMode;
              setExitConfirmMode(null);
              if (mode === 'leave_match') {
                handleExitMatch();
              } else {
                if (activeMatch) handleExitMatch();
                onCloseWindow?.();
              }
            }}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white text-xs font-black shadow-md cursor-pointer transition active:scale-[0.98]"
          >
            نعم، خروج
          </button>
          <button
            type="button"
            onClick={() => setExitConfirmMode(null)}
            className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-black border border-slate-200 dark:border-slate-700 cursor-pointer transition active:scale-[0.98]"
          >
            البقاء في اللعبة
          </button>
        </div>
      </div>
    </div>
  );

  const filteredOnlineUsersForInvite = useMemo(() => {
    const q = inviteSearchQuery.trim().toLowerCase();
    if (!q) return availableOnlineUsers;
    return availableOnlineUsers.filter(
      (u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q)
    );
  }, [availableOnlineUsers, inviteSearchQuery]);

  const isInviteModalHostAllowed = !activeMatch || activeMatch.hostId === currentUser.id;
  const invitePickerModal = showInvitePicker && (
    <div
      dir="rtl"
      onClick={() => setShowInvitePicker(false)}
      className="fixed inset-0 z-[380] bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="دعوة لاعب متصل للودو"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
      >
        <div className="p-4 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] border-b border-purple-200/80 dark:border-amber-400/25 text-[#2A1747] dark:text-amber-50 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/70 dark:bg-white/10 border border-purple-200/80 dark:border-amber-300/30 flex items-center justify-center shrink-0 text-purple-700 dark:text-amber-300">
              <UserPlus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black truncate">
                {isInviteModalHostAllowed ? 'دعوة صديق لطاولة اللودو 🎲' : 'طاولة اللودو'}
              </h3>
              <p className="text-[11px] text-purple-800/80 dark:text-amber-200/85">
                المتصلون الآن: {availableOnlineUsers.length} • طاولة {activeMatch ? activeMatch.playerCount : playerCount} لاعبين
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowInvitePicker(false)}
            className="p-1.5 rounded-full bg-white/75 dark:bg-white/15 hover:bg-white dark:hover:bg-white/25 text-[#2A1747] dark:text-amber-50 border border-purple-200/70 dark:border-white/15 cursor-pointer transition"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isInviteModalHostAllowed ? (
          <div className="p-6 text-center text-xs font-bold text-slate-600 dark:text-slate-300">
            في انتظار المضيف لدعوة اللاعبين أو بدء المباراة...
          </div>
        ) : (
          <div className="p-3.5 space-y-3 flex-1 min-h-0 flex flex-col">
            <div className="relative shrink-0">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={inviteSearchQuery}
                onChange={(e) => setInviteSearchQuery(e.target.value)}
                placeholder="ابحث عن عضو متصل بالاسم..."
                className="w-full pr-9 pl-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {filteredOnlineUsersForInvite.length === 0 ? (
              <div className="py-8 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                {availableOnlineUsers.length === 0
                  ? 'لا يوجد أعضاء متصلون آخرون حالياً — يمكنك مشاركة رابط الدعوة!'
                  : 'لا توجد نتائج مطابقة لبحثك'}
              </div>
            ) : (
              <div className="space-y-2 overflow-y-auto flex-1 pr-0.5">
                {filteredOnlineUsersForInvite.map((u) => {
                  const alreadyInvited =
                    invitedTargetIds.has(u.id) ||
                    Boolean(activeMatch?.seats.some((s) => s.userId === u.id));
                  return (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-600 transition"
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
                        disabled={alreadyInvited}
                        onClick={() => startOnlineLobbyAndInvite(u, activeMatch ? activeMatch.playerCount : playerCount)}
                        className={`px-3 py-1.5 rounded-xl text-white text-[11px] font-black flex items-center gap-1.5 shrink-0 shadow-xs transition ${
                          alreadyInvited
                            ? 'bg-emerald-600/90 cursor-default'
                            : 'bg-gradient-to-r from-rose-500 to-amber-500 hover:brightness-110 cursor-pointer active:scale-95'
                        }`}
                      >
                        {alreadyInvited ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>بانتظار القبول ⏳</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-3 h-3" />
                            <span>دعوة</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (!activeMatch && matchMode === 'online' && onlineHostRef) {
    return (
      <div
        dir="rtl"
        className={
          fullWindow
            ? 'w-full h-full flex flex-col items-center justify-center bg-[radial-gradient(circle_at_center,#1852bc_0%,#0c3178_56%,#061b48_100%)] p-6 text-white'
            : 'rounded-2xl p-8 bg-gradient-to-br from-[#0b2f75] via-[#1448a8] to-[#082154] border-2 border-amber-300/60 text-white flex flex-col items-center justify-center shadow-xl'
        }
      >
        <div className="w-full max-w-sm rounded-3xl bg-white/10 border border-amber-300/40 backdrop-blur-md p-6 flex flex-col items-center text-center gap-4 shadow-2xl">
          <LudoRoyalLogo className="w-16 h-16" />
          <div className="flex items-center gap-2 text-base font-black text-amber-200">
            <Loader2 className="w-5 h-5 animate-spin text-amber-300" />
            <span>Joining game...</span>
          </div>
          <p className="text-xs font-bold text-sky-100/90">
            جاري الانضمام لطاولة اللودو وتجهيز اللاعبين الآن...
          </p>
          <button
            type="button"
            onClick={() => {
              handleExitMatch();
              if (fullWindow) onCloseWindow?.();
            }}
            className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-black cursor-pointer transition"
          >
            إلغاء والرجوع
          </button>
        </div>
      </div>
    );
  }

  if (!activeMatch) {
    return (
      <div
        dir="rtl"
        className={fullWindow ? 'w-full h-full overflow-y-auto overscroll-contain max-w-4xl mx-auto px-3 sm:px-5 pt-3 pb-6 space-y-3.5' : 'space-y-4'}
      >
        {exitConfirmModal}
        {invitePickerModal}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3 rounded-2xl bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] text-[#2A1747] dark:text-amber-50 border border-purple-200/80 dark:border-amber-400/25 p-3 shadow-sm">
            <div>
              <h2 className="text-base sm:text-lg font-black text-[#2A1747] dark:text-amber-200 flex items-center gap-2.5">
                <LudoRoyalLogo className="w-10 h-10" />
                <span>لعبة اللودو الملكية (2 – 4 لاعبين)</span>
              </h2>
              <p className="text-xs text-purple-900/75 dark:text-amber-100/85 mt-0.5 font-semibold">
                نرد ثلاثي الأبعاد، حركة فائقة السلاسة {adaptiveTiming.hz}Hz، ومفاجأة الرقم الذهبي 7!
              </p>
            </div>
            {fullWindow && onCloseWindow && (
              <button
                type="button"
                onClick={() => setExitConfirmMode('close_window')}
                className="px-3 py-1.5 rounded-xl bg-white/80 dark:bg-white/15 hover:bg-white dark:hover:bg-white/25 text-[#2A1747] dark:text-amber-50 border border-purple-200/80 dark:border-white/20 text-xs font-black flex items-center gap-1 shrink-0 cursor-pointer transition active:scale-95"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>رجوع</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="text-xs font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-indigo-500" />
                <span>عدد اللاعبين (2 - 4):</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([2, 3, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setPlayerCount(cnt)}
                    className={`py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                      playerCount === cnt
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-500 shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            </div>

            {!isStrictOwner && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="text-xs font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5 text-amber-500" />
                  <span>رهان الكوينز (اختياري):</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[0, 25, 50, 100].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setWager(amt)}
                      className={`py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                        wager === amt
                          ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-amber-50'
                      }`}
                    >
                      {amt === 0 ? 'مجاني' : `${amt} 🪙`}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setInviteSearchQuery('');
                setShowInvitePicker(true);
              }}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-l from-rose-600 via-pink-600 to-indigo-600 hover:brightness-110 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-md active:scale-[0.99] transition cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>دعوة صديق لطاولة أونلاين 🎲</span>
            </button>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setInviteSearchQuery('');
                setShowInvitePicker(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/70 border border-amber-200 dark:border-amber-700/70 text-amber-800 dark:text-amber-200 text-xs font-black flex items-center gap-1.5 cursor-pointer transition active:scale-95"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>دعوة</span>
            </button>
            <button
              type="button"
              onClick={handleNativeSocialShare}
              className="px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 border border-indigo-200 dark:border-indigo-700/70 text-indigo-700 dark:text-indigo-200 text-xs font-black flex items-center gap-1.5 cursor-pointer transition active:scale-95"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>مشاركة</span>
            </button>
          </div>

          <LudoControlMatchmaker
            currentUser={currentUser}
            onMatchFound={(ref) => {
              settledMatchIdRef.current = '';
              setMatchMode('online');
              setOnlineHostRef(ref);
            }}
          />
        </div>
      </div>
    );
  }

  const topLeftSeatColor = CLOCKWISE_COLORS[(0 - boardRotSteps + 4) % 4];
  const topRightSeatColor = CLOCKWISE_COLORS[(1 - boardRotSteps + 4) % 4];
  const bottomLeftSeatColor = CLOCKWISE_COLORS[(3 - boardRotSteps + 4) % 4];
  const bottomRightSeatColor = CLOCKWISE_COLORS[(2 - boardRotSteps + 4) % 4];

  const renderCornerSeatPod = (seatColor: LudoColor, align: 'left' | 'right', isTopRow: boolean) => {
    const seatIdx = activeMatch.seats.findIndex((s) => s.color === seatColor);
    if (seatIdx === -1) {
      return <div key={`spacer_${seatColor}`} className="h-[54px] sm:h-[58px]" aria-hidden="true" />;
    }
    const seat = activeMatch.seats[seatIdx];
    const finishOrder = Array.isArray(activeMatch.finishOrder) ? activeMatch.finishOrder : [];
    const finishRankIdx = finishOrder.indexOf(seat.color);
    const isFinishedSeat = finishRankIdx >= 0;
    const isTurn = isMatchPlaying(activeMatch.status) && activeMatch.turnIndex === seatIdx && !isFinishedSeat;
    const isSelfSeat = seat.userId === currentUser.id;
    const finishedCount = (activeMatch.tokens[seat.color] || []).filter((p) => p === 56).length;
    const isReacting = visibleReaction && visibleReaction.color === seat.color;

    const cornerRankBadge = (() => {
      if (finishRankIdx === 0) {
        return { label: 'تاج 1 👑', cls: 'bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 border-white/70' };
      }
      if (finishRankIdx === 1) {
        return activeMatch.seats.length === 2 && activeMatch.status === 'finished'
          ? { label: 'خاسر 😅', cls: 'bg-slate-800/90 text-slate-200 border-white/25' }
          : { label: 'تاج 2 🥈', cls: 'bg-gradient-to-r from-slate-200 to-slate-300 text-slate-900 border-white/70' };
      }
      if (finishRankIdx === 2) {
        return activeMatch.seats.length === 3 && activeMatch.status === 'finished'
          ? { label: 'خاسر 😅', cls: 'bg-slate-800/90 text-slate-200 border-white/25' }
          : { label: 'تاج 3 🥉', cls: 'bg-gradient-to-r from-amber-600 to-orange-700 text-white border-amber-200/70' };
      }
      if (finishRankIdx >= 3) {
        return { label: 'خاسر 😅', cls: 'bg-slate-800/90 text-slate-200 border-white/25' };
      }
      return null;
    })();

    const onlineUserRecord = !isSelfSeat
      ? allOnlineUsers.find((u) => u.id === seat.userId)
      : currentUser;

    const matchedAvatar =
      seat.avatar ||
      onlineUserRecord?.avatar ||
      '';

    const canOpenProfile = Boolean(seat.playerType === 'human' && !isSelfSeat && seat.userId && onOpenUserProfile);
    const handleAvatarClick = () => {
      if (!canOpenProfile || !onOpenUserProfile) return;
      const profileTarget: User =
        onlineUserRecord ||
        buildFallbackLudoUser({
          id: seat.userId,
          name: seat.name || 'عضو شات مصر',
          avatar: matchedAvatar,
          role: seat.role || 'member',
          vipBadge: seat.vipBadge || '',
          country: seat.country || 'مصر',
          countryFlag: seat.countryFlag || '🇪🇬',
        });
      onOpenUserProfile(profileTarget);
    };

    const avatarRingMap: Record<LudoColor, string> = {
      red: 'border-rose-400',
      green: 'border-emerald-400',
      yellow: 'border-amber-300',
      blue: 'border-sky-400',
    };

    const avatarContent = (
      <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 ${avatarRingMap[seat.color]} shadow-md shrink-0 overflow-hidden bg-slate-900`}>
        {matchedAvatar ? (
          <img
            src={matchedAvatar}
            alt={seat.name}
            referrerPolicy="no-referrer"
            className="w-full h-full rounded-full object-cover"
          />
        ) : (
          <div className="w-full h-full rounded-full overflow-hidden">
            <LudoPortraitSvg isBot={seat.playerType === 'bot'} color={seat.color} />
          </div>
        )}
      </div>
    );

    const avatarBox = canOpenProfile ? (
      <button
        type="button"
        onClick={handleAvatarClick}
        title="عرض الملف الشخصي / طلب صداقة أو رسالة خاصة"
        className="rounded-full cursor-pointer transition hover:scale-105 active:scale-95 focus:outline-none ring-offset-1 hover:ring-2 hover:ring-cyan-300"
      >
        {avatarContent}
      </button>
    ) : (
      avatarContent
    );

    const seatAccentBar: Record<LudoColor, string> = {
      red: 'bg-rose-500 border-rose-100',
      green: 'bg-emerald-500 border-emerald-100',
      yellow: 'bg-amber-400 border-yellow-100',
      blue: 'bg-sky-500 border-sky-100',
    };

    const canRollThisSeat =
      isTurn &&
      isMyTurn &&
      activeMatch.phase === 'roll' &&
      !isRolling &&
      !isStepping;

    const turnPct = Math.max(0, Math.min(100, (turnSecondsLeft / LUDO_TURN_SECONDS) * 100));
    const timerStrokeColor =
      turnSecondsLeft > 25 ? '#22c55e' : turnSecondsLeft > 12 ? '#f59e0b' : '#ef4444';

    const wrapDiceWithTimerRing = (node: React.ReactNode) => (
      <div className="relative p-[3px] rounded-[15px] bg-slate-950/60 overflow-visible">
        <svg
          viewBox="0 0 48 48"
          className="absolute inset-0 w-full h-full pointer-events-none z-40"
          aria-hidden="true"
        >
          <rect
            x="2"
            y="2"
            width="44"
            height="44"
            rx="12"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="3"
          />
          <rect
            x="2"
            y="2"
            width="44"
            height="44"
            rx="12"
            fill="none"
            stroke={timerStrokeColor}
            strokeWidth="3.2"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={100}
            strokeDashoffset={100 - turnPct}
            style={{ transition: 'stroke-dashoffset 0.25s linear, stroke 0.3s ease' }}
          />
        </svg>
        {node}
        <span
          className={`absolute -top-2 ${
            align === 'right' ? '-left-1.5' : '-right-1.5'
          } z-50 px-1 py-[1px] rounded-md text-[8px] font-black tabular-nums leading-none shadow-md border border-white/70 ${
            turnSecondsLeft <= 12
              ? 'bg-rose-600 text-white animate-pulse'
              : 'bg-slate-950 text-amber-200'
          }`}
        >
          {turnSecondsLeft}s
        </span>
      </div>
    );

    const diceSlot = isTurn ? (
      wrapDiceWithTimerRing(
        canRollThisSeat ? (
          <button
            type="button"
            onClick={() => performDiceRoll(activeMatch)}
            className="relative group shrink-0 overflow-visible cursor-pointer active:scale-95 transition focus:outline-none block"
            title="رمي النرد"
          >
            <div className="rounded-xl ring-2 ring-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.9)] animate-pulse overflow-visible">
              <Dice3D compact value={activeMatch.diceValue || 6} rolling={isRolling} />
            </div>
            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-full bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 text-[8px] font-black whitespace-nowrap shadow-md border border-white/80 z-50">
              رمي
            </span>
          </button>
        ) : (
          <div className="relative shrink-0 overflow-visible">
            <Dice3D compact value={activeMatch.diceValue || 6} rolling={isRolling} />
            {isMyTurn && activeMatch.phase === 'move' && (
              <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-full bg-emerald-400 text-slate-950 text-[8px] font-black whitespace-nowrap shadow-md z-50">
                {activeMatch.diceValue === 7 ? '✨ 7' : 'حرّك'}
              </span>
            )}
          </div>
        )
      )
    ) : (
      <div
        className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-100/15 to-amber-100/10 border border-amber-200/40 flex items-center justify-center shrink-0 shadow-inner"
        aria-hidden="true"
      >
        <div className="w-4 h-4 rounded-[4px] border border-white/25 bg-white/10 flex items-center justify-center">
          <span className="w-1.5 h-1.5 rounded-full bg-white/55" />
        </div>
      </div>
    );

    const micBelowCard = isSelfSeat ? (
      <button
        type="button"
        onClick={toggleLudoMic}
        title={isLudoMicOn ? 'كتم المايك' : 'تشغيل المايك'}
        className={`px-2 py-0.5 rounded-lg border flex items-center justify-center gap-1 text-[9.5px] font-black cursor-pointer transition active:scale-95 shadow-xs ${
          isLudoMicOn
            ? 'bg-emerald-500 text-white border-emerald-200 shadow-[0_0_8px_rgba(16,185,129,0.85)]'
            : 'bg-[#08235a]/90 hover:bg-[#0d327c] text-white/95 border-white/25'
        }`}
      >
        {isLudoMicOn ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
        <span>{isLudoMicOn ? 'المايك مفتوح' : 'تشغيل المايك'}</span>
      </button>
    ) : seat.playerType === 'human' ? (
      <span
        className="px-2 py-0.5 rounded-lg bg-[#08235a]/75 border border-white/20 text-white/80 flex items-center justify-center gap-1 text-[9px] font-bold"
        title="مايك اللاعب"
      >
        <MicOff className="w-2.5 h-2.5" />
        <span>المايك</span>
      </span>
    ) : null;

    return (
      <div key={seat.color} className="flex flex-col items-stretch gap-1 min-w-0 overflow-visible">
        <div
          dir="ltr"
          className={`relative px-1.5 py-1.5 rounded-xl bg-gradient-to-b from-[#0e4ca8] via-[#0a3c8a] to-[#062761] border-2 transition-all flex items-center justify-between gap-1.5 min-w-0 overflow-visible shadow-[0_6px_14px_rgba(0,0,0,0.42),inset_0_1px_1px_rgba(255,255,255,0.28)] ${
            align === 'right' ? 'flex-row-reverse' : 'flex-row'
          } ${
            isTurn
              ? 'border-amber-300 ring-2 ring-amber-300/95 shadow-[0_0_18px_rgba(253,224,71,0.85)] z-20'
              : 'border-amber-300/60 z-10'
          }`}
        >
          {isReacting && (
            <div
              key={visibleReaction.id}
              className={`ludo-emote-pop-fade absolute ${isTopRow ? '-bottom-6' : '-top-6'} ${
                align === 'left' ? 'left-2' : 'right-2'
              } z-50 px-2.5 py-0.5 rounded-full bg-white text-slate-900 border-2 border-amber-400 shadow-xl flex items-center gap-1 whitespace-nowrap pointer-events-none`}
            >
              <span
                className={`text-sm leading-none ${
                  visibleReaction.emoji === '😂' || visibleReaction.emoji === '🤣'
                    ? 'ludo-emoji-laugh'
                    : visibleReaction.emoji === '😡'
                    ? 'ludo-emoji-angry'
                    : ''
                }`}
              >
                {visibleReaction.emoji}
              </span>
              {visibleReaction.label && <span className="text-[9.5px] font-black">{visibleReaction.label}</span>}
            </div>
          )}

          <div
            className={`flex items-center gap-1.5 min-w-0 flex-1 ${
              align === 'right' ? 'flex-row-reverse' : 'flex-row'
            }`}
          >
            <div className="relative shrink-0">
              {avatarBox}
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border ${seatAccentBar[seat.color]} shadow-xs`}
              />
            </div>

            <div
              className={`flex flex-col justify-center min-w-0 flex-1 ${
                align === 'right' ? 'items-end' : 'items-start'
              }`}
            >
              <span
                dir="rtl"
                className={`text-[10.5px] sm:text-[11px] font-black text-white drop-shadow-xs truncate max-w-full leading-tight ${
                  align === 'right' ? 'text-right' : 'text-left'
                }`}
              >
                {seat.name}
              </span>
              <div className="flex items-center gap-1 mt-0.5 min-w-0">
                <div className="flex items-center gap-0.5 bg-black/35 rounded-md px-1 py-[1px] border border-white/15 shrink-0">
                  <span className="w-2.5 h-3 shrink-0 inline-flex">
                    <LudoTeardropPin
                      color={seat.color}
                      uid={`hud_${seat.color}`}
                      avatar={matchedAvatar}
                      isBot={seat.playerType === 'bot'}
                    />
                  </span>
                  <span className="text-[8.5px] font-black text-amber-100 tabular-nums leading-none">
                    {finishedCount}/4
                  </span>
                </div>
                {cornerRankBadge ? (
                  <span
                    className={`px-1.5 py-[1px] rounded border text-[8px] font-black shrink-0 leading-none shadow-xs ${cornerRankBadge.cls}`}
                  >
                    {cornerRankBadge.label}
                  </span>
                ) : isTurn ? (
                  <span className="px-1 py-[1px] rounded bg-amber-300 text-slate-950 text-[8px] font-black shrink-0 leading-none shadow-xs">
                    {isMyTurn ? 'دورك' : 'يلعب'}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="shrink-0 flex items-center justify-center overflow-visible">
            {diceSlot}
          </div>
        </div>

        {micBelowCard && (
          <div className={`flex ${align === 'right' ? 'justify-end' : 'justify-start'} px-0.5`}>
            {micBelowCard}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      dir="rtl"
      className={
        fullWindow
          ? 'w-full h-full overflow-y-auto overflow-x-hidden flex flex-col justify-between bg-[radial-gradient(circle_at_center,#1852bc_0%,#0c3178_56%,#061b48_100%)] px-2 sm:px-4 pt-1.5 sm:pt-2 pb-[max(env(safe-area-inset-bottom,0px),10px)] gap-1 select-none'
          : 'space-y-2.5 bg-gradient-to-br from-[#0b2f75] via-[#1448a8] to-[#082154] border-2 border-amber-300/60 rounded-2xl p-2.5 sm:p-3.5 shadow-xl'
      }
    >
      {exitConfirmModal}

      <div className="w-full max-w-[450px] mx-auto space-y-1 shrink-0 relative z-40">
        <div className="flex items-center justify-between gap-1.5 bg-gradient-to-l from-[#0a2b6e] via-[#13429c] to-[#92400e] border border-amber-300/60 rounded-xl px-1.5 py-1 shadow-md text-white">
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setExitConfirmMode(fullWindow ? 'close_window' : 'leave_match')}
              className="px-2 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-[10.5px] font-black flex items-center gap-1 cursor-pointer transition active:scale-95"
              title="رجوع / خروج من اللعبة"
            >
              <ArrowRight className="w-3 h-3" />
              <span>رجوع</span>
            </button>

            <button
              type="button"
              onClick={handleNativeSocialShare}
              title="مشاركة رابط اللودو"
              className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/25 text-[10.5px] font-black flex items-center gap-1 cursor-pointer transition active:scale-95"
            >
              <Share2 className="w-3 h-3 shrink-0" />
              <span>مشاركة</span>
            </button>

            {activeMatch.hostId === currentUser.id && (
              <button
                type="button"
                onClick={() => {
                  setInviteSearchQuery('');
                  setShowInvitePicker(true);
                }}
                title="دعوة أصدقاء"
                className="px-2 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10.5px] font-black flex items-center gap-1 cursor-pointer transition active:scale-95"
              >
                <UserPlus className="w-3 h-3 shrink-0" />
                <span>دعوة</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setIsLudoSoundMuted((m) => {
                  const next = !m;
                  toast.info(next ? 'تم كتم صوت اللودو 🔇' : 'تم تشغيل صوت اللودو 🔊');
                  return next;
                });
              }}
              title={isLudoSoundMuted ? 'تشغيل مؤثرات اللودو' : 'كتم مؤثرات اللودو'}
              className={`w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer transition active:scale-95 ${
                isLudoSoundMuted
                  ? 'bg-rose-500 text-white border-rose-300'
                  : 'bg-white/15 hover:bg-white/25 text-white border-white/25'
              }`}
            >
              {isLudoSoundMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          </div>
          <span className="text-[10px] font-black text-amber-100 px-1.5 truncate">
            {activeMatch.lastActionText || `طاولة اللودو (${activeMatch.playerCount} لاعبين)`}
          </span>
        </div>

        {(!fullWindow || isMatchWaiting(activeMatch.status)) && (
          <div className="bg-gradient-to-l from-[#FFFBEB]/96 via-[#FEF9E7]/96 to-[#FFFDF5]/96 border border-amber-300/80 rounded-xl px-2.5 py-1.5 shadow-sm flex flex-wrap items-center justify-between gap-2 shrink-0 text-slate-900">
            <div className="flex items-center gap-2 min-w-0">
              <LudoRoyalLogo className="w-7 h-7" />
              <div className="min-w-0">
                <div className="text-xs font-black text-amber-900 flex items-center gap-1.5 truncate">
                  <span>طاولة اللودو ({activeMatch.playerCount} لاعبين)</span>
                  {matchMode === 'online' && (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-black border border-emerald-300">
                      مباشر
                    </span>
                  )}
                </div>
                <p className="text-[10px] font-bold text-slate-600 truncate">
                  {activeMatch.lastActionText || 'استعد للعب!'}
                </p>
              </div>
            </div>

          </div>
        )}
      </div>

      {invitePickerModal}

      <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-1 py-0.5 w-full max-w-[450px] mx-auto relative overflow-visible">
        <div dir="ltr" className="w-full grid grid-cols-2 gap-1.5 sm:gap-2 shrink-0 overflow-visible">
          {renderCornerSeatPod(topLeftSeatColor, 'left', true)}
          {renderCornerSeatPod(topRightSeatColor, 'right', true)}
        </div>

        <div
          dir="ltr"
          style={
            fullWindow
              ? {
                  width:
                    isMatchWaiting(activeMatch.status)
                      ? 'min(calc(100vw - 24px), calc(100dvh - 405px), 380px)'
                      : 'min(calc(100vw - 24px), calc(100dvh - 345px), 392px)',
                  minWidth: '220px',
                }
              : undefined
          }
          className={`relative shrink-0 overflow-visible ${
            fullWindow ? '' : 'w-full max-w-[392px]'
          } aspect-square rounded-[16px] bg-white border-2 border-amber-300/85 shadow-[0_18px_40px_rgba(0,0,0,0.48)] select-none`}
        >
          <LudoStaticBoard rotSteps={boardRotSteps} />

          {positionedTokens.map((token) => {
            const meta = COLOR_META[token.color];
            const isInYard = token.progress < 0;
            const currentTurnColor = activeMatch.seats[activeMatch.turnIndex]?.color;
            const isActiveTurnToken =
              isMatchPlaying(activeMatch.status) &&
              token.color === currentTurnColor &&
              !token.isInactiveSeat;
            const pinSizeClass = isInYard
              ? 'w-[106%] h-[116%] -mt-[4%]'
              : token.stackCount > 1
              ? 'w-[96%] h-[106%] -mt-[8%]'
              : 'w-[114%] h-[126%] -mt-[12%]';
            const baseScale = token.isStepActive
              ? 1.22
              : token.isMovable
              ? 1.15
              : isActiveTurnToken
              ? 1.12
              : 1;
            const liftY = token.isStepActive ? '-12%' : isInYard ? '0%' : '-4%';
            return (
              <button
                key={token.key}
                type="button"
                disabled={!token.isMovable || token.isInactiveSeat}
                onClick={() => {
                  if (token.isMovable && !token.isInactiveSeat && activeMatch) {
                    executeTokenMove(activeMatch, token.tokenIdx);
                  }
                }}
                style={{
                  top: 0,
                  left: 0,
                  width: `${100 / 15}%`,
                  height: `${100 / 15}%`,
                  transition: `transform ${adaptiveTiming.transitionMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                  transform: `translate3d(${token.renderCol * 100}%, ${token.renderRow * 100}%, 0)`,
                }}
                className={`absolute bg-transparent p-0 border-0 flex items-center justify-center overflow-visible will-change-transform ${
                  token.isInactiveSeat
                    ? 'z-10 opacity-55 pointer-events-none grayscale-[15%]'
                    : token.isStepActive
                    ? 'z-40 drop-shadow-[0_10px_12px_rgba(0,0,0,0.5)]'
                    : token.isMovable
                    ? 'z-30 cursor-pointer drop-shadow-[0_0_10px_rgba(250,204,21,0.95)]'
                    : isActiveTurnToken
                    ? 'z-25 drop-shadow-[0_3px_6px_rgba(0,0,0,0.35)]'
                    : 'z-20 cursor-default'
                }`}
                aria-label={`حجر ${meta.label}`}
              >
                <span
                  style={{
                    transition: `transform ${adaptiveTiming.transitionMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                    transform: `translate3d(0, ${liftY}, 0) scale(${baseScale})`,
                  }}
                  className={`relative flex items-center justify-center shrink-0 pointer-events-none ${pinSizeClass}`}
                >
                  {Boolean(transientAmanKeys[token.key]) && !token.isInactiveSeat && !token.isStepActive && (
                    <span
                      key={transientAmanKeys[token.key]}
                      className="aman-transient-badge absolute -top-3 left-1/2 px-1.5 py-[1px] rounded-full bg-amber-300/95 text-slate-950 border border-white/90 text-[7px] font-black leading-none shadow-sm whitespace-nowrap pointer-events-none z-50"
                    >
                      أمان
                    </span>
                  )}
                  <span className={`w-full h-full flex items-center justify-center ${token.isMovable ? 'animate-bounce' : ''}`}>
                    <LudoTeardropPin
                      color={token.color}
                      uid={token.key}
                      highlighted={token.isMovable || token.isStepActive}
                      avatar={token.avatar}
                      isBot={token.isBot}
                    />
                  </span>
                </span>
              </button>
            );
          })}

          {boardBurst && (() => {
            const [burstRow, burstCol] = rotateCoords(boardBurst.row, boardBurst.col, boardRotSteps);
            return (
              <div
                key={boardBurst.id}
                style={{
                  top: `${((burstRow + 0.5) / 15) * 100}%`,
                  left: `${((burstCol + 0.5) / 15) * 100}%`,
                }}
                className="ludo-star-burst-pop absolute z-50 pointer-events-none whitespace-nowrap"
              >
                <span
                  className={`px-2.5 py-1 rounded-full text-[10.5px] font-black shadow-xl border ${
                    boardBurst.tone === 'home'
                      ? 'bg-gradient-to-r from-amber-300 via-yellow-300 to-emerald-300 text-slate-950 border-white'
                      : boardBurst.tone === 'capture'
                      ? 'bg-gradient-to-r from-rose-600 to-orange-500 text-white border-amber-200'
                      : 'bg-gradient-to-r from-amber-400 to-yellow-200 text-slate-950 border-white'
                  }`}
                >
                  {boardBurst.label}
                </span>
              </div>
            );
          })()}
        </div>

        <div dir="ltr" className="w-full grid grid-cols-2 gap-1.5 sm:gap-2 shrink-0 overflow-visible">
          {renderCornerSeatPod(bottomLeftSeatColor, 'left', false)}
          {renderCornerSeatPod(bottomRightSeatColor, 'right', false)}
        </div>
      </div>

      <div className="w-full max-w-[450px] mx-auto space-y-1.5 shrink-0 overflow-visible relative z-30">
        {isMatchPlaying(activeMatch.status) &&
          activeMatch.phase === 'move' &&
          activeMatch.diceValue === 7 &&
          isMyTurn &&
          !isStepping && (() => {
            const caps = getGolden7Capabilities(activeMatch);
            return (
              <div className="w-full p-2.5 rounded-2xl bg-gradient-to-r from-amber-950/95 via-yellow-900/95 to-amber-950/95 border-2 border-yellow-300 shadow-[0_0_22px_rgba(250,204,21,0.5)] space-y-1.5 animate-in fade-in">
                <div className="flex items-center justify-between text-[11px] font-black text-yellow-200">
                  <span>✨ الرقم الذهبي 7 — اختر حركتك الخاصة:</span>
                  <span className="px-2 py-0.5 rounded-full bg-yellow-400 text-slate-950 text-[10px]">7 الذهبي</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!caps.strikeTarget}
                    onClick={() => executeGolden7StrikeOpponent(activeMatch)}
                    className={`py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition shadow-md ${
                      caps.strikeTarget
                        ? 'bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white cursor-pointer active:scale-95 border border-rose-300'
                        : 'bg-slate-800/70 text-slate-400 border border-slate-700 cursor-not-allowed'
                    }`}
                  >
                    <span>⚔️ قتل الخصم</span>
                  </button>
                  <button
                    type="button"
                    disabled={!caps.safeJumpTarget}
                    onClick={() => executeGolden7SafeJump(activeMatch)}
                    className={`py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition shadow-md ${
                      caps.safeJumpTarget
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-white cursor-pointer active:scale-95 border border-emerald-200'
                        : 'bg-slate-800/70 text-slate-400 border border-slate-700 cursor-not-allowed'
                    }`}
                  >
                    <span>🛡️ أقرب مكان أمان</span>
                  </button>
                </div>
              </div>
            );
          })()}

        {activeMatch.status === 'finished' && (() => {
          const rawOrder = Array.isArray(activeMatch.finishOrder) && activeMatch.finishOrder.length > 0
            ? activeMatch.finishOrder
            : [
                ...(activeMatch.winnerColor ? [activeMatch.winnerColor] : []),
                ...activeMatch.seats.map((s) => s.color).filter((c) => c !== activeMatch.winnerColor),
              ];
          const displayAward = verifiedWinCoins > 0 ? verifiedWinCoins : activeMatch.coinsAwardedAmount || 0;
          return (
            <>
              <div
                dir="rtl"
                className="fixed inset-0 z-[260] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
                role="dialog"
                aria-modal="true"
              >
                <div className="w-full max-w-md bg-gradient-to-b from-[#0b2a66] via-[#071f4d] to-[#041436] border-2 border-amber-400/80 rounded-3xl p-5 text-white shadow-2xl space-y-4">
                  <div className="flex flex-col items-center text-center space-y-1.5">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-300 via-yellow-500 to-amber-700 text-slate-950 flex items-center justify-center shadow-lg border border-amber-100">
                      <Crown className="w-8 h-8" />
                    </div>
                    <h3 className="text-lg font-black text-amber-200">
                      انتهت الجولة — ترتيب الفائزين 🏆
                    </h3>
                    <p className="text-xs font-bold text-sky-100">
                      المركز الأول: {activeMatch.winnerName}
                      {displayAward > 0 ? ` (+${displayAward} 🪙)` : ''}
                    </p>
                  </div>

                  <div className="space-y-2">
                    {rawOrder.map((c, idx) => {
                      const s = activeMatch.seats.find((seatItem) => seatItem.color === c);
                      if (!s) return null;
                      const isLastLoser = idx === rawOrder.length - 1 && idx > 0;
                      const placeLabel =
                        idx === 0
                          ? '👑 المركز الأول'
                          : isLastLoser
                          ? '😅 المركز الأخير'
                          : idx === 1
                          ? '🥈 المركز الثاني'
                          : '🥉 المركز الثالث';
                      return (
                        <div
                          key={c}
                          className={`flex items-center justify-between px-3 py-2 rounded-2xl border text-xs font-black ${
                            idx === 0
                              ? 'bg-amber-400/20 border-amber-300 text-amber-100'
                              : 'bg-white/10 border-white/15 text-white'
                          }`}
                        >
                          <span>{placeLabel}</span>
                          <span className="truncate max-w-[170px]">{s.name}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleExitMatch}
                      className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 hover:brightness-105 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-lg"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>جولة جديدة</span>
                    </button>
                  </div>
                </div>
              </div>
              <div className="w-full p-2 rounded-2xl bg-gradient-to-r from-amber-500 via-rose-500 to-pink-600 text-white flex items-center justify-between gap-2 shadow-lg border border-amber-200/70">
                <span className="text-xs font-black truncate">
                  🏆 الفائز: {activeMatch.winnerName} {displayAward > 0 ? `(+${displayAward} 🪙)` : ''}
                </span>
                <button
                  type="button"
                  onClick={handleExitMatch}
                  className="px-2.5 py-1 rounded-xl bg-white text-rose-700 text-xs font-black flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>جولة جديدة</span>
                </button>
              </div>
            </>
          );
        })()}

        {/* Compact Non-Blocking لودو المعلمين Banter & Quick Emojis Strip */}
        <div className="flex items-center justify-between gap-1 bg-[#08235a]/92 border border-amber-300/45 rounded-xl px-1.5 py-1 overflow-x-auto scrollbar-none shadow-sm">
          <span className="text-[10px] font-black text-amber-200 flex items-center gap-1 px-1 shrink-0">
            <Smile className="w-3.5 h-3.5 text-amber-300" />
            <span>لودو المعلمين:</span>
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {QUICK_EMOTIONS.map((em) => {
              const animClass =
                em.emoji === '😂'
                  ? 'ludo-emoji-laugh'
                  : em.emoji === '😡'
                  ? 'ludo-emoji-angry'
                  : 'hover:scale-115 transition-transform inline-block';
              return (
                <button
                  key={em.emoji}
                  type="button"
                  onClick={() => handleSendEmotion(em.emoji, em.label)}
                  title={em.label}
                  className="flex items-center justify-center w-8 h-7 rounded-lg bg-white/8 hover:bg-white/20 active:scale-90 transition cursor-pointer shrink-0"
                >
                  <span className={`text-base leading-none ${animClass}`}>{em.emoji}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-[#08235a]/92 border border-amber-300/40 rounded-xl px-1.5 py-1 overflow-x-auto scrollbar-none shadow-sm">
          <span className="text-[9.5px] font-black text-amber-200 flex items-center gap-1 px-1 shrink-0">
            <MessageCircle className="w-3 h-3 text-amber-300" />
            <span>عبارات:</span>
          </span>
          {QUICK_LUDO_PHRASES.map((ph) => (
            <button
              key={ph.text}
              type="button"
              onClick={() => handleSendEmotion(ph.emoji, ph.text)}
              className="px-2 py-0.5 rounded-full bg-white/12 hover:bg-amber-400/25 border border-white/20 text-[10px] font-black text-white whitespace-nowrap active:scale-95 transition cursor-pointer shrink-0"
            >
              {ph.text}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
