import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Dices,
  Users,
  Cpu,
  Coins,
  Crown,
  RotateCcw,
  Send,
  CheckCircle2,
  UserPlus,
  Sparkles,
  LogOut,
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
  Search
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { User } from '../types/chat';
import {
  LudoColor,
  LudoMatchState,
  LudoReaction,
  LudoSeat,
  createLudoMatch,
  sendLudoInvite,
  sendLudoReaction,
  subscribeToLudoMatch,
  updateLudoMatch,
  syncUserProfileToFirebase
} from '../services/firebase';
import { AvatarWithFrame } from './AvatarWithFrame';
import { VerifiedBadge } from '../utils/verifiedBadge';
import { sounds } from '../utils/soundEffects';
import { toast } from '../utils/appToast';
import { isUserAdminOrOwner } from '../data/seedData';

export interface ActiveLudoRef {
  hostId: string;
  matchId: string;
}

export type PendingLudoStartRequest =
  | { type: 'bot'; playerCount: 2 | 3 | 4; wager: number }
  | { type: 'online_lobby'; playerCount: 2 | 3 | 4; wager: number }
  | { type: 'invite_user'; targetUser: User; playerCount: 2 | 3 | 4; wager: number };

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
}

// 52 clockwise main track coordinates [row, col] on a 15x15 Ludo board (0-indexed)
const MAIN_TRACK_COORDS: [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0],
  [6, 0],
];

const START_TRACK_INDEX: Record<LudoColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

const HOME_STRETCH_COORDS: Record<LudoColor, [number, number][]> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

const SAFE_TRACK_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);
const STAR_ONLY_INDICES = new Set<number>([8, 21, 34, 47]);

const YARD_SLOTS: Record<LudoColor, [number, number][]> = {
  red: [[1.6, 1.6], [1.6, 3.4], [3.4, 1.6], [3.4, 3.4]],
  green: [[1.6, 10.6], [1.6, 12.4], [3.4, 10.6], [3.4, 12.4]],
  yellow: [[10.6, 10.6], [10.6, 12.4], [12.4, 10.6], [12.4, 12.4]],
  blue: [[10.6, 1.6], [10.6, 3.4], [12.4, 1.6], [12.4, 3.4]],
};

const GOAL_SLOTS: Record<LudoColor, [number, number]> = {
  red: [7, 6.15],
  green: [6.15, 7],
  yellow: [7, 7.85],
  blue: [7.85, 7],
};

const COLOR_META: Record<
  LudoColor,
  {
    label: string;
    bg: string;
    tokenStyle: string;
    capStyle: string;
    pinOuter: string;
    pinInnerLight: string;
    pinInnerDark: string;
    ring: string;
    softBg: string;
    text: string;
    border: string;
  }
> = {
  red: {
    label: 'الأحمر',
    bg: 'bg-[#e11d48]',
    tokenStyle: 'bg-gradient-to-b from-[#fb7185] via-[#e11d48] to-[#9f1239] border-rose-200',
    capStyle: 'bg-gradient-to-br from-rose-200 via-[#e11d48] to-[#9f1239]',
    pinOuter: '#9f1239',
    pinInnerLight: '#fb7185',
    pinInnerDark: '#e11d48',
    ring: 'ring-rose-400',
    softBg: 'bg-rose-50 dark:bg-rose-950/50',
    text: 'text-rose-700 dark:text-rose-300',
    border: 'border-[#e11d48]',
  },
  green: {
    label: 'الأخضر',
    bg: 'bg-[#16a34a]',
    tokenStyle: 'bg-gradient-to-b from-[#4ade80] via-[#16a34a] to-[#14532d] border-emerald-200',
    capStyle: 'bg-gradient-to-br from-emerald-200 via-[#16a34a] to-[#14532d]',
    pinOuter: '#14532d',
    pinInnerLight: '#4ade80',
    pinInnerDark: '#16a34a',
    ring: 'ring-emerald-400',
    softBg: 'bg-emerald-50 dark:bg-emerald-950/50',
    text: 'text-emerald-700 dark:text-emerald-300',
    border: 'border-[#16a34a]',
  },
  yellow: {
    label: 'الأصفر',
    bg: 'bg-[#eab308]',
    tokenStyle: 'bg-gradient-to-b from-[#fde047] via-[#eab308] to-[#a16207] border-amber-200',
    capStyle: 'bg-gradient-to-br from-yellow-200 via-[#eab308] to-[#a16207]',
    pinOuter: '#a16207',
    pinInnerLight: '#fde047',
    pinInnerDark: '#eab308',
    ring: 'ring-amber-300',
    softBg: 'bg-amber-50 dark:bg-amber-950/50',
    text: 'text-amber-700 dark:text-amber-300',
    border: 'border-[#eab308]',
  },
  blue: {
    label: 'الأزرق',
    bg: 'bg-[#0284c7]',
    tokenStyle: 'bg-gradient-to-b from-[#38bdf8] via-[#0284c7] to-[#0c4a6e] border-sky-200',
    capStyle: 'bg-gradient-to-br from-sky-200 via-[#0284c7] to-[#0c4a6e]',
    pinOuter: '#0c4a6e',
    pinInnerLight: '#38bdf8',
    pinInnerDark: '#0284c7',
    ring: 'ring-sky-400',
    softBg: 'bg-sky-50 dark:bg-sky-950/50',
    text: 'text-sky-700 dark:text-sky-300',
    border: 'border-[#0284c7]',
  },
};

const LudoTeardropPin: React.FC<{
  color: LudoColor;
  uid: string;
  highlighted?: boolean;
}> = ({ color, uid, highlighted }) => {
  const reactUid = useId().replace(/:/g, '');
  const meta = COLOR_META[color];
  const shellGradId = `ludoPinBody_${uid}_${reactUid}`;
  const coreGradId = `ludoPinCore_${uid}_${reactUid}`;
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
      </defs>
      {highlighted && (
        <circle
          cx="20"
          cy="18"
          r="17.5"
          fill="none"
          stroke="#fde047"
          strokeWidth="2.5"
          className="animate-ping"
          style={{ transformOrigin: '20px 18px' }}
        />
      )}
      {/* Ground Drop Shadow */}
      <ellipse cx="20" cy="40" rx="10.5" ry="2.8" fill="rgba(0,0,0,0.48)" />
      {/* 3D Teardrop Map-Pin Pawn ("دبوس") */}
      <path
        d="M20 3.2 C11.4 3.2 6.2 9.4 6.2 16.8 C6.2 26.2 17.6 36.2 19.4 38.6 C19.7 39 20.3 39 20.6 38.6 C22.4 36.2 33.8 26.2 33.8 16.8 C33.8 9.4 28.6 3.2 20 3.2 Z"
        fill={`url(#${shellGradId})`}
        stroke={highlighted ? '#fef08a' : '#0f172a'}
        strokeWidth={highlighted ? '2.1' : '1.35'}
        strokeLinejoin="round"
      />
      {/* Crisp White Circular Pin Head */}
      <circle
        cx="20"
        cy="16.4"
        r="8.8"
        fill={`url(#${coreGradId})`}
        stroke="rgba(15,23,42,0.22)"
        strokeWidth="0.9"
      />
      {/* Inner Colored Pin Jewel */}
      <circle
        cx="20"
        cy="16.4"
        r="4.7"
        fill={`url(#${shellGradId})`}
      />
      {/* Top Specular Gloss Highlight */}
      <ellipse
        cx="16.4"
        cy="11.2"
        rx="2.6"
        ry="1.35"
        transform="rotate(-26 16.4 11.2)"
        fill="rgba(255,255,255,0.82)"
      />
    </svg>
  );
};

const QUICK_EMOTIONS: Array<{ emoji: string; label: string }> = [
  { emoji: '😂', label: 'ضحك' },
  { emoji: '🔥', label: 'حماس' },
  { emoji: '😎', label: 'رايق' },
  { emoji: '😭', label: 'لااا' },
  { emoji: '👏', label: 'عاش' },
  { emoji: '🤩', label: 'جامد' },
  { emoji: '😡', label: 'هنتقم' },
  { emoji: '🎯', label: 'قناص' },
];

const QUICK_LUDO_PHRASES: Array<{ emoji: string; text: string }> = [
  { emoji: '😎', text: 'العب هكسبك!' },
  { emoji: '🔥', text: 'يلا بينا 🔥' },
  { emoji: '😉', text: 'مفاجأة قريبة' },
  { emoji: '🎲', text: 'دوري أنا' },
  { emoji: '👏', text: 'عاش يا بطل' },
  { emoji: '😂', text: 'حظك حلو!' },
];

function getSeatColorsForCount(count: 2 | 3 | 4): LudoColor[] {
  if (count === 2) return ['red', 'yellow'];
  if (count === 3) return ['red', 'green', 'yellow'];
  return ['red', 'green', 'yellow', 'blue'];
}

function createInitialTokens(): Record<LudoColor, number[]> {
  return {
    red: [-1, -1, -1, -1],
    green: [-1, -1, -1, -1],
    yellow: [-1, -1, -1, -1],
    blue: [-1, -1, -1, -1],
  };
}

function getGlobalTrackIndex(color: LudoColor, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (START_TRACK_INDEX[color] + progress) % 52;
}

function getTokenBoardCoords(color: LudoColor, progress: number, tokenIdx: number): [number, number] {
  if (progress < 0) return YARD_SLOTS[color][tokenIdx];
  if (progress <= 50) {
    const idx = getGlobalTrackIndex(color, progress)!;
    return MAIN_TRACK_COORDS[idx];
  }
  if (progress <= 55) {
    return HOME_STRETCH_COORDS[color][progress - 51];
  }
  return GOAL_SLOTS[color];
}

function getMovableTokenIndices(tokens: number[], dice: number): number[] {
  const res: number[] = [];
  tokens.forEach((p, idx) => {
    if (p === 56) return;
    if (p === -1) {
      if (dice === 6) res.push(idx);
    } else if (p + dice <= 56) {
      res.push(idx);
    }
  });
  return res;
}

function pickBestBotMove(
  color: LudoColor,
  allTokens: Record<LudoColor, number[]>,
  activeColors: LudoColor[],
  dice: number
): number {
  const movable = getMovableTokenIndices(allTokens[color], dice);
  if (movable.length === 0) return -1;
  if (movable.length === 1) return movable[0];

  let bestIdx = movable[0];
  let bestScore = -999;

  for (const idx of movable) {
    const cur = allTokens[color][idx];
    const next = cur === -1 ? 0 : cur + dice;
    let score = 0;

    if (cur === -1 && dice === 6) score += 65;
    if (next === 56) score += 120;
    if (next >= 51 && cur <= 50) score += 55;

    if (next >= 0 && next <= 50) {
      const targetGlobal = getGlobalTrackIndex(color, next)!;
      if (SAFE_TRACK_INDICES.has(targetGlobal)) score += 32;
      else {
        for (const opp of activeColors) {
          if (opp === color) continue;
          const hasOppHere = (allTokens[opp] || []).some(
            (op) => op >= 0 && op <= 50 && getGlobalTrackIndex(opp, op) === targetGlobal
          );
          if (hasOppHere) score += 110;
        }
      }
    }
    score += Math.max(0, cur) * 0.4;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }
  return bestIdx;
}

const DICE_DOTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const DICE_FACE_ROTATION: Record<number, string> = {
  1: 'rotateX(0deg) rotateY(0deg)',
  2: 'rotateX(0deg) rotateY(-90deg)',
  3: 'rotateX(-90deg) rotateY(0deg)',
  4: 'rotateX(90deg) rotateY(0deg)',
  5: 'rotateX(0deg) rotateY(90deg)',
  6: 'rotateX(0deg) rotateY(180deg)',
};

const Dice3D: React.FC<{ value: number; rolling: boolean; compact?: boolean }> = ({
  value,
  rolling,
  compact = false,
}) => {
  const tz = compact ? 14 : 20;
  const faces: Array<{ num: number; transform: string }> = [
    { num: 1, transform: `rotateY(0deg) translateZ(${tz}px)` },
    { num: 2, transform: `rotateY(90deg) translateZ(${tz}px)` },
    { num: 3, transform: `rotateX(90deg) translateZ(${tz}px)` },
    { num: 4, transform: `rotateX(-90deg) translateZ(${tz}px)` },
    { num: 5, transform: `rotateY(-90deg) translateZ(${tz}px)` },
    { num: 6, transform: `rotateY(180deg) translateZ(${tz}px)` },
  ];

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
    {/* Royal Crown Crest */}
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
    {/* Outer Beveled Gold Board Shield */}
    <rect x="8" y="15" width="48" height="44" rx="11" fill="url(#ludoLogoRim)" stroke="#451a03" strokeWidth="1.6" />
    <rect x="11" y="18" width="42" height="38" rx="8.5" fill="#0f172a" />
    {/* 4 Vibrant Ludo King Quadrants */}
    <path d="M13 20.5 Q13 19.5 14 19.5 H31.5 V36.5 H13 Z" fill="#e51a2e" />
    <path d="M32.5 19.5 H50 Q51 19.5 51 20.5 V36.5 H32.5 Z" fill="#0ea94b" />
    <path d="M13 37.5 H31.5 V54.5 H14 Q13 54.5 13 53.5 Z" fill="#0088e8" />
    <path d="M32.5 37.5 H51 V53.5 Q51 54.5 50 54.5 H32.5 Z" fill="#ffd200" />
    {/* Crisp White Cross Path */}
    <rect x="29" y="19.5" width="6" height="35" fill="#ffffff" opacity="0.94" />
    <rect x="13" y="34" width="38" height="6" fill="#ffffff" opacity="0.94" />
    {/* Center 3D Tilted Ivory Die */}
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

function getBoardCellMeta(r: number, c: number) {
  if (r < 6 && c < 6) return { type: 'yard' as const, color: 'red' as LudoColor };
  if (r < 6 && c > 8) return { type: 'yard' as const, color: 'green' as LudoColor };
  if (r > 8 && c > 8) return { type: 'yard' as const, color: 'yellow' as LudoColor };
  if (r > 8 && c < 6) return { type: 'yard' as const, color: 'blue' as LudoColor };
  if (r >= 6 && r <= 8 && c >= 6 && c <= 8) return { type: 'goal' as const };
  if (r === 7 && c >= 1 && c <= 5) return { type: 'home' as const, color: 'red' as LudoColor };
  if (c === 7 && r >= 1 && r <= 5) return { type: 'home' as const, color: 'green' as LudoColor };
  if (r === 7 && c >= 9 && c <= 13) return { type: 'home' as const, color: 'yellow' as LudoColor };
  if (c === 7 && r >= 9 && r <= 13) return { type: 'home' as const, color: 'blue' as LudoColor };
  const trackIdx = MAIN_TRACK_COORDS.findIndex(([tr, tc]) => tr === r && tc === c);
  let startColor: LudoColor | null = null;
  if (trackIdx === 0) startColor = 'red';
  if (trackIdx === 13) startColor = 'green';
  if (trackIdx === 26) startColor = 'yellow';
  if (trackIdx === 39) startColor = 'blue';
  const isStar = STAR_ONLY_INDICES.has(trackIdx);
  return { type: 'track' as const, startColor, isStar };
}

const CLOCKWISE_COLORS: LudoColor[] = ['red', 'green', 'yellow', 'blue'];

function rotateCoords(r: number, c: number, steps: 0 | 1 | 2 | 3): [number, number] {
  if (steps === 0) return [r, c];
  if (steps === 1) return [c, 14 - r];
  if (steps === 2) return [14 - r, 14 - c];
  return [14 - c, r];
}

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
              red: 'bg-[#e51a2e]',
              green: 'bg-[#16a34a]',
              yellow: 'bg-[#eab308]',
              blue: 'bg-[#0284c7]',
            };
            const isInnerWhite =
              (lr >= 1 && lr <= 4 && lc >= 1 && lc <= 4) ||
              (lr >= 1 && lr <= 4 && lc >= 10 && lc <= 13) ||
              (lr >= 10 && lr <= 13 && lc >= 10 && lc <= 13) ||
              (lr >= 10 && lr <= 13 && lc >= 1 && lc <= 4);
            return (
              <div
                key={i}
                className={isInnerWhite ? 'bg-white' : bgMap[cell.color]}
              />
            );
          }

          if (cell.type === 'goal') {
            return <div key={i} className="bg-white" />;
          }

          if (cell.type === 'home') {
            const homeBg: Record<LudoColor, string> = {
              red: 'bg-[#e51a2e]',
              green: 'bg-[#16a34a]',
              yellow: 'bg-[#eab308]',
              blue: 'bg-[#0284c7]',
            };
            return (
              <div
                key={i}
                className={`${homeBg[cell.color]} border-[0.5px] border-slate-900/35`}
              />
            );
          }

          const startBg: Record<LudoColor, string> = {
            red: 'bg-[#e51a2e] text-white',
            green: 'bg-[#16a34a] text-white',
            yellow: 'bg-[#eab308] text-white',
            blue: 'bg-[#0284c7] text-white',
          };

          return (
            <div
              key={i}
              className={`border-[0.5px] border-slate-600/55 flex items-center justify-center relative ${
                cell.startColor
                  ? startBg[cell.startColor]
                  : cell.isStar
                  ? 'bg-amber-50'
                  : 'bg-white'
              }`}
            >
              {(cell.startColor || cell.isStar) && (
                <svg
                  viewBox="0 0 24 24"
                  className={`w-[64%] h-[64%] ${
                    cell.startColor
                      ? 'text-white drop-shadow-xs'
                      : 'text-amber-500 drop-shadow-[0_1px_1px_rgba(180,83,9,0.28)]'
                  }`}
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M12 2.4l2.75 5.58 6.16.9-4.46 4.35 1.05 6.13L12 16.46l-5.5 2.9 1.05-6.13L3.09 8.88l6.16-.9L12 2.4z" />
                </svg>
              )}
            </div>
          );
        })}
      </div>

      {/* Inner Classic Yard Frames with crisp square contour */}
      {yardFrames.map((yPos, yi) => (
        <div
          key={yi}
          style={{
            top: `${(yPos.top / 15) * 100}%`,
            left: `${(yPos.left / 15) * 100}%`,
            width: `${(4 / 15) * 100}%`,
            height: `${(4 / 15) * 100}%`,
          }}
          className={`absolute rounded-xl border-[1.5px] border-slate-900/25 shadow-[inset_0_2px_6px_rgba(15,23,42,0.12)] pointer-events-none`}
        />
      ))}

      {/* Classic 4-Quadrant Triangular Center Hub (Clean Triangles + Royal Medallion, Zero Arrows) */}
      <div
        style={{
          top: `${(6 / 15) * 100}%`,
          left: `${(6 / 15) * 100}%`,
          width: '20%',
          height: '20%',
        }}
        className="absolute pointer-events-none border-[0.8px] border-slate-800/75 overflow-hidden"
      >
        <svg viewBox="0 0 100 100" className="w-full h-full block" aria-hidden="true">
          <g transform={`rotate(${rotSteps * 90} 50 50)`}>
            {/* Red Finish Triangle (Left -> Center) */}
            <polygon points="0,0 50,50 0,100" fill="#e51a2e" stroke="#0f172a" strokeWidth="1.25" />

            {/* Green Finish Triangle (Top -> Center) */}
            <polygon points="0,0 100,0 50,50" fill="#16a34a" stroke="#0f172a" strokeWidth="1.25" />

            {/* Yellow Finish Triangle (Right -> Center) */}
            <polygon points="100,0 100,100 50,50" fill="#eab308" stroke="#0f172a" strokeWidth="1.25" />

            {/* Blue Finish Triangle (Bottom -> Center) */}
            <polygon points="0,100 50,50 100,100" fill="#0284c7" stroke="#0f172a" strokeWidth="1.25" />
          </g>
          {/* Crisp Double-Ring Center Royal Medallion */}
          <circle cx="50" cy="50" r="14.5" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.2" />
          <circle cx="50" cy="50" r="11.4" fill="#fef3c7" stroke="#78350f" strokeWidth="0.9" />
          <path
            d="M43.2 53.6 L44.5 46.4 L47.7 49.4 L50 44.4 L52.3 49.4 L55.5 46.4 L56.8 53.6 Z"
            fill="#d97706"
            stroke="#78350f"
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Yard Base Sockets */}
      {(['red', 'green', 'yellow', 'blue'] as LudoColor[]).map((color) =>
        YARD_SLOTS[color].map(([sr, sc], idx) => {
          const [vr, vc] = rotateCoords(sr, sc, rotSteps);
          return (
            <div
              key={`slot_${color}_${idx}`}
              style={{
                top: `${((vr + 0.5) / 15) * 100}%`,
                left: `${((vc + 0.5) / 15) * 100}%`,
                width: `${(0.95 / 15) * 100}%`,
                height: `${(0.95 / 15) * 100}%`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/85 ${COLOR_META[color].bg} shadow-[inset_0_2px_4px_rgba(0,0,0,0.4),0_1px_2px_rgba(0,0,0,0.28)] pointer-events-none`}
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
  onOpenPrivateMessages,
  unreadPrivateCount = 0,
}) => {
  const isStrictOwner = isUserAdminOrOwner(currentUser);
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(2);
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
  const draftShareMatchIdRef = useRef<string>(`ludo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const [exitConfirmMode, setExitConfirmMode] = useState<'close_window' | 'leave_match' | null>(null);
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
  const prevCommittedTokensRef = useRef<Record<LudoColor, number[]> | null>(null);
  const localSteppingKeyRef = useRef<string | null>(null);

  const triggerBoardBurst = (row: number, col: number, label: string, tone: 'star' | 'home' | 'capture') => {
    const id = Date.now() + Math.random();
    setBoardBurst({ id, row, col, label, tone });
    if (boardBurstTimerRef.current) clearTimeout(boardBurstTimerRef.current);
    boardBurstTimerRef.current = setTimeout(() => {
      setBoardBurst((curr) => (curr?.id === id ? null : curr));
    }, 1150);
  };

  const clearStepTimers = () => {
    stepTimersRef.current.forEach((t) => clearTimeout(t));
    stepTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      if (reactionTimerRef.current) clearTimeout(reactionTimerRef.current);
      if (boardBurstTimerRef.current) clearTimeout(boardBurstTimerRef.current);
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
      if (noMoveTimerRef.current) clearTimeout(noMoveTimerRef.current);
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

  // Animate step-by-step square-by-square along the path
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

    if (fromProg < 0 || toProg <= fromProg) {
      setSteppingTokens({ [key]: toProg });
      setIsStepping(true);
      const t = setTimeout(() => {
        onDone?.();
        setSteppingTokens({});
        setIsStepping(false);
        localSteppingKeyRef.current = null;
      }, 195);
      stepTimersRef.current.push(t);
      return;
    }

    const totalSteps = toProg - fromProg;
    const STEP_MS = 195;
    setIsStepping(true);

    for (let s = 1; s <= totalSteps; s++) {
      const targetStep = fromProg + s;
      const t = setTimeout(() => {
        setSteppingTokens({ [key]: targetStep });
        if (!isLudoSoundMutedRef.current) {
          sounds.playLudoStep(s);
        }
      }, (s - 1) * STEP_MS);
      stepTimersRef.current.push(t);
    }

    const endT = setTimeout(() => {
      // Commit destination state first in the same React render batch so there is zero snap-back stutter
      onDone?.();
      setSteppingTokens({});
      setIsStepping(false);
      localSteppingKeyRef.current = null;
    }, totalSteps * STEP_MS + 35);
    stepTimersRef.current.push(endT);
  };

  // Dedicated, isolated Firestore onSnapshot listener for live Ludo match
  useEffect(() => {
    if (!onlineHostRef?.hostId || !onlineHostRef?.matchId) return;
    prevCommittedTokensRef.current = null;
    const unsub = subscribeToLudoMatch(onlineHostRef.hostId, onlineHostRef.matchId, (match) => {
      if (!match) return;

      // Animate remote player moves square-by-square smoothly
      const prev = prevCommittedTokensRef.current;
      if (prev && match.tokens) {
        let remoteMoved: { color: LudoColor; tokenIdx: number; from: number; to: number } | null = null;
        (['red', 'green', 'yellow', 'blue'] as LudoColor[]).forEach((c) => {
          const pArr = prev[c] || [];
          const nArr = match.tokens[c] || [];
          for (let i = 0; i < 4; i++) {
            const fp = pArr[i];
            const tp = nArr[i];
            if (typeof fp === 'number' && typeof tp === 'number' && tp > fp && tp - fp <= 6) {
              const key = `${c}_${i}`;
              if (localSteppingKeyRef.current !== key) {
                remoteMoved = { color: c, tokenIdx: i, from: fp, to: tp };
              }
            }
          }
        });
        if (remoteMoved) {
          const rm = remoteMoved as { color: LudoColor; tokenIdx: number; from: number; to: number };
          runSquareBySquareSteps(rm.color, rm.tokenIdx, rm.from, rm.to);
        }
      }
      prevCommittedTokensRef.current = match.tokens;

      setActiveMatch(match);
      if (match.latestReaction && Date.now() - (match.latestReaction.createdAt || 0) < 12000) {
        showFloatingReaction(match.latestReaction);
      }
    });
    return () => unsub();
  }, [onlineHostRef?.hostId, onlineHostRef?.matchId]);

  // Consume external accepted Ludo invite from App top banner
  useEffect(() => {
    if (!externalLudoMatchRef) return;
    setMatchMode('online');
    setOnlineHostRef(externalLudoMatchRef);
    onConsumeExternalLudoMatchRef?.();
  }, [externalLudoMatchRef, onConsumeExternalLudoMatchRef]);

  // Consume quick invite target triggered from OnlineUsersModal ("المتصلين")
  useEffect(() => {
    if (!externalQuickInviteUser || !externalQuickInviteUser.id) return;
    const target = externalQuickInviteUser;
    onConsumeExternalQuickInviteUser?.();
    startOnlineLobbyAndInvite(target, 2);
  }, [externalQuickInviteUser]);

  // Consume direct launch request from GamesView Launcher Card so game always opens directly in Full Screen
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

  // Settle winner +50 coins & full victory confetti strictly once per match (in-memory + persisted guard)
  useEffect(() => {
    if (!activeMatch || activeMatch.status !== 'finished' || !activeMatch.winnerColor) return;
    const settleKey = `${activeMatch.id}_${activeMatch.winnerColor}`;
    if (settledMatchIdRef.current === settleKey) return;
    settledMatchIdRef.current = settleKey;

    const storageKey = `shat_masr_ludo_awarded_${currentUser.id}`;
    let alreadyPersistedAward = false;
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed: string[] = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed) && parsed.includes(settleKey)) {
        alreadyPersistedAward = true;
      } else {
        const nextList = [...(Array.isArray(parsed) ? parsed : []), settleKey].slice(-60);
        localStorage.setItem(storageKey, JSON.stringify(nextList));
      }
    } catch {}

    const winningSeat = activeMatch.seats.find((s) => s.color === activeMatch.winnerColor);
    const didCurrentUserWin = winningSeat?.userId === currentUser.id;
    if (didCurrentUserWin) {
      if (!isLudoSoundMutedRef.current) sounds.playLudoWinFanfare();
      try {
        confetti({ particleCount: 120, spread: 85, origin: { y: 0.58 } });
        setTimeout(() => {
          try {
            confetti({ particleCount: 70, angle: 60, spread: 60, origin: { x: 0.1, y: 0.6 } });
            confetti({ particleCount: 70, angle: 120, spread: 60, origin: { x: 0.9, y: 0.6 } });
          } catch {}
        }, 260);
      } catch {}

      if (!alreadyPersistedAward) {
        const prize = activeMatch.wager > 0 ? activeMatch.wager * activeMatch.seats.length + 50 : 50;
        const nextBalance = coinsRef.current + prize;
        coinsRef.current = nextBalance;
        onUpdateCoins(nextBalance);
        syncUserProfileToFirebase({ ...currentUser, coins: nextBalance }).catch(() => {});
        toast.success(`🏆 مبروك الفوز باللودو! تم إضافة +${prize.toLocaleString()} كوينز لرصيدك 🎉`);
      } else {
        toast.success('🏆 مبروك الفوز بمباراة اللودو!');
      }
    } else {
      toast.info(`🏆 فاز ${winningSeat?.name || activeMatch.winnerName || 'اللاعب'} في لعبة اللودو!`);
    }
  }, [activeMatch?.status, activeMatch?.winnerColor, activeMatch?.id, currentUser.id, onUpdateCoins]);

  const startLocalBotGame = (count: 2 | 3 | 4, wagerOverride?: number) => {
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
      seats,
      tokens: createInitialTokens(),
      turnIndex: 0,
      diceValue: null,
      phase: 'roll',
      consecutiveSixes: 0,
      lastActionText: 'بدأت المباراة! دورك لرمي النرد 🎲',
      winnerColor: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    settledMatchIdRef.current = '';
    setMatchMode('local');
    setOnlineHostRef(null);
    setActiveMatch(match);
    if (!isLudoSoundMutedRef.current) sounds.playCoinsReward();
  };

  const createOnlineLobby = async (
    count: 2 | 3 | 4,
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
      hostId: currentUser.id,
      hostName: currentUser.name,
      playerCount: count,
      wager: activeWager,
      status: 'lobby',
      seats,
      tokens: createInitialTokens(),
      turnIndex: 0,
      diceValue: null,
      phase: 'roll',
      consecutiveSixes: 0,
      lastActionText: 'طاولة اللودو جاهزة • قم بدعوة اللاعبين المتصلين 🎲',
      winnerColor: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    if (activateImmediately) {
      settledMatchIdRef.current = '';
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
      activeMatch.status === 'lobby' &&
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

  const startOnlineLobbyAndInvite = async (target: User, count: 2 | 3 | 4 = playerCount, wagerOverride?: number) => {
    const hasOpenLobby = Boolean(
      activeMatch &&
      matchMode === 'online' &&
      activeMatch.status === 'lobby' &&
      activeMatch.hostId === currentUser.id
    );
    let lobby = hasOpenLobby
      ? activeMatch!
      : await createOnlineLobby(count, wagerOverride, undefined, false);
    if (!lobby) return;

    const seatIdx = lobby.seats.findIndex((s, i) => i > 0 && !s.joined && !s.userId);
    const chosenSeat = seatIdx >= 0 ? lobby.seats[seatIdx] : lobby.seats[1];
    const writes: Promise<unknown>[] = [];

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
      lobby = { ...lobby, seats: updatedSeats };
      if (hasOpenLobby) {
        setActiveMatch(lobby);
      }
      writes.push(updateLudoMatch(lobby.hostId, lobby.id, { seats: updatedSeats }));
    }

    writes.push(
      sendLudoInvite({
        matchId: lobby.id,
        hostUser: currentUser,
        targetUserId: target.id,
        seatColor: chosenSeat?.color || 'yellow',
        playerCount: lobby.playerCount,
        wager: lobby.wager,
      })
    );

    setInvitedTargetIds((prev) => new Set([...prev, target.id]));
    toast.success(
      hasOpenLobby
        ? `تم إرسال دعوة اللودو إلى ${target.name} 🎲`
        : `تم إرسال دعوة اللودو إلى ${target.name} — ستفتح اللعبة فور قبوله 🎲`
    );
    if (!hasOpenLobby && fullWindow && onCloseWindow) {
      setShowInvitePicker(false);
      onCloseWindow();
    }
    await Promise.all(writes);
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
      status: 'playing',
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

  const persistMatchPatch = (nextState: LudoMatchState, patch: Partial<LudoMatchState>) => {
    prevCommittedTokensRef.current = nextState.tokens;
    setActiveMatch(nextState);
    if (matchMode === 'online' && onlineHostRef) {
      updateLudoMatch(onlineHostRef.hostId, onlineHostRef.matchId, patch).catch(() => {});
    }
  };

  const currentSeat = activeMatch?.seats[activeMatch.turnIndex] || null;
  const isMyTurn = Boolean(
    activeMatch &&
      activeMatch.status === 'playing' &&
      currentSeat &&
      currentSeat.playerType === 'human' &&
      currentSeat.userId === currentUser.id
  );

  const movableTokenIndices = useMemo(() => {
    if (
      !activeMatch ||
      activeMatch.status !== 'playing' ||
      activeMatch.phase !== 'move' ||
      !activeMatch.diceValue ||
      !currentSeat ||
      isStepping
    ) {
      return [];
    }
    return getMovableTokenIndices(activeMatch.tokens[currentSeat.color] || [-1, -1, -1, -1], activeMatch.diceValue);
  }, [activeMatch, currentSeat, isStepping]);

  const executeTokenMove = (matchSnapshot: LudoMatchState, tokenIdx: number) => {
    if (isStepping) return;
    const seat = matchSnapshot.seats[matchSnapshot.turnIndex];
    const dice = matchSnapshot.diceValue;
    if (!seat || !dice) return;
    const color = seat.color;
    const myTokens = [...(matchSnapshot.tokens[color] || [-1, -1, -1, -1])];
    const curProg = myTokens[tokenIdx];
    const nextProg = curProg === -1 ? 0 : curProg + dice;
    if (nextProg > 56) return;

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

      if (reachedGoal) {
        if (!isLudoSoundMutedRef.current) sounds.playLudoHomeEntry();
        triggerBoardBurst(7, 7, '🎯 وصل للبيت!', 'home');
        try {
          confetti({
            particleCount: didWin ? 60 : 34,
            spread: 58,
            origin: { y: 0.54 },
            colors: ['#facc15', '#34d399', '#38bdf8', '#f43f5e'],
          });
        } catch {}
      } else if (capturedOpponent) {
        if (!isLudoSoundMutedRef.current) sounds.playLudoCapture();
        triggerBoardBurst(targetCoords[0], targetCoords[1], '🔥 أكل حجر!', 'capture');
      } else if (landedOnSafeStar) {
        if (!isLudoSoundMutedRef.current) sounds.playLudoStarLand();
        triggerBoardBurst(targetCoords[0], targetCoords[1], '⭐ خانة أمان!', 'star');
        try {
          confetti({
            particleCount: 16,
            spread: 42,
            startVelocity: 18,
            ticks: 45,
            origin: { y: 0.55 },
            colors: ['#fde047', '#fbbf24', '#ffffff'],
          });
        } catch {}
      }

      if (didWin) {
        const patch: Partial<LudoMatchState> = {
          tokens: nextTokens,
          status: 'finished',
          winnerColor: color,
          winnerName: seat.name,
          diceValue: null,
          phase: 'roll',
          lastActionText: `🏆 فاز ${seat.name} بالمباراة!`,
        };
        persistMatchPatch({ ...matchSnapshot, ...patch }, patch);
        return;
      }

      const bonusTurn = dice === 6 || capturedOpponent || reachedGoal;
      const nextTurnIndex = bonusTurn
        ? matchSnapshot.turnIndex
        : (matchSnapshot.turnIndex + 1) % matchSnapshot.seats.length;
      const nextSeat = matchSnapshot.seats[nextTurnIndex];

      const actionMsg = captureText
        ? `${captureText} (دور إضافي!)`
        : reachedGoal
        ? `🎯 وصل حجر ${seat.name} للبيت! (دور إضافي)`
        : landedOnSafeStar
        ? `⭐ وقف ${seat.name} في خانة النجمة الآمنة!`
        : bonusTurn
        ? `🎲 ${seat.name} حصل على 6 ويلعب مرة أخرى!`
        : `حرّك ${seat.name} خطواته • الدور الآن لـ ${nextSeat?.name}`;

      const patch: Partial<LudoMatchState> = {
        tokens: nextTokens,
        turnIndex: nextTurnIndex,
        phase: 'roll',
        diceValue: null,
        consecutiveSixes: dice === 6 ? matchSnapshot.consecutiveSixes : 0,
        lastActionText: actionMsg,
      };
      persistMatchPatch({ ...matchSnapshot, ...patch }, patch);
    });
  };

  const performDiceRoll = (matchSnapshot: LudoMatchState) => {
    if (isRolling || isStepping || matchSnapshot.status !== 'playing' || matchSnapshot.phase !== 'roll') return;
    const seat = matchSnapshot.seats[matchSnapshot.turnIndex];
    if (!seat) return;

    setIsRolling(true);
    if (!isLudoSoundMutedRef.current) sounds.playDiceRoll();
    setTimeout(() => {
      setIsRolling(false);
      const rolled = Math.floor(Math.random() * 6) + 1;
      const nextSixes = rolled === 6 ? (matchSnapshot.consecutiveSixes || 0) + 1 : 0;

      if (nextSixes >= 3) {
        const nextTurn = (matchSnapshot.turnIndex + 1) % matchSnapshot.seats.length;
        const nextSeat = matchSnapshot.seats[nextTurn];
        const patch: Partial<LudoMatchState> = {
          diceValue: 6,
          phase: 'roll',
          consecutiveSixes: 0,
          turnIndex: nextTurn,
          lastActionText: `⚠️ ثلاث ستات متتالية لـ ${seat.name}! انتقل الدور إلى ${nextSeat?.name}`,
        };
        persistMatchPatch({ ...matchSnapshot, ...patch }, patch);
        return;
      }

      const legal = getMovableTokenIndices(matchSnapshot.tokens[seat.color] || [-1, -1, -1, -1], rolled);
      if (legal.length === 0) {
        const rolledState: LudoMatchState = {
          ...matchSnapshot,
          diceValue: rolled,
          phase: 'move',
          consecutiveSixes: nextSixes,
          lastActionText: `🎲 رمى ${seat.name} (${rolled}) — لا توجد حركة متاحة`,
        };
        persistMatchPatch(rolledState, {
          diceValue: rolled,
          phase: 'move',
          consecutiveSixes: nextSixes,
          lastActionText: rolledState.lastActionText,
        });
        if (noMoveTimerRef.current) clearTimeout(noMoveTimerRef.current);
        noMoveTimerRef.current = setTimeout(() => {
          const nextTurn = (matchSnapshot.turnIndex + 1) % matchSnapshot.seats.length;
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

      const moveState: LudoMatchState = {
        ...matchSnapshot,
        diceValue: rolled,
        phase: 'move',
        consecutiveSixes: nextSixes,
        lastActionText: `🎲 حصل ${seat.name} على ${rolled}! اختر حجراً للتحريك`,
      };
      persistMatchPatch(moveState, {
        diceValue: rolled,
        phase: 'move',
        consecutiveSixes: nextSixes,
        lastActionText: moveState.lastActionText,
      });
    }, 380);
  };

  // Smart Bot turn driver (only Host executes Bot turns)
  useEffect(() => {
    if (!activeMatch || activeMatch.status !== 'playing' || isStepping || isRolling) return;
    if (matchMode === 'online' && activeMatch.hostId !== currentUser.id) return;
    const seat = activeMatch.seats[activeMatch.turnIndex];
    if (!seat || seat.playerType !== 'bot') return;

    if (botTimerRef.current) clearTimeout(botTimerRef.current);
    if (activeMatch.phase === 'roll') {
      botTimerRef.current = setTimeout(() => {
        performDiceRoll(activeMatch);
      }, 360);
    } else if (activeMatch.phase === 'move' && activeMatch.diceValue) {
      const legal = getMovableTokenIndices(activeMatch.tokens[seat.color] || [-1, -1, -1, -1], activeMatch.diceValue);
      if (legal.length > 0) {
        botTimerRef.current = setTimeout(() => {
          const activeColors = activeMatch.seats.map((s) => s.color);
          const chosen = pickBestBotMove(seat.color, activeMatch.tokens, activeColors, activeMatch.diceValue!);
          if (chosen >= 0) executeTokenMove(activeMatch, chosen);
        }, 320);
      }
    }
    return () => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
    };
  }, [activeMatch, matchMode, currentUser.id, isStepping, isRolling]);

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
    if (botTimerRef.current) clearTimeout(botTimerRef.current);
    if (noMoveTimerRef.current) clearTimeout(noMoveTimerRef.current);
    clearStepTimers();
    stopLudoMic();
    setIsStepping(false);
    setSteppingTokens({});
    setActiveMatch(null);
    setOnlineHostRef(null);
    setShowInvitePicker(false);
    setInvitedTargetIds(new Set());
  };

  const availableOnlineUsers = useMemo(
    () => allOnlineUsers.filter((u) => u.id && u.id !== currentUser.id),
    [allOnlineUsers, currentUser.id]
  );

  // Viewer-relative viewpoint rotation so EVERY player always sees their own color & avatar in Bottom-Right ("تحت يمين")
  const mySeatColor = useMemo<LudoColor>(() => {
    if (!activeMatch) return 'yellow';
    const found = activeMatch.seats.find((s) => s.userId === currentUser.id);
    return found?.color || 'yellow';
  }, [activeMatch, currentUser.id]);

  const boardRotSteps = useMemo<0 | 1 | 2 | 3>(() => {
    const idx = CLOCKWISE_COLORS.indexOf(mySeatColor);
    return (((2 - idx + 4) % 4) as 0 | 1 | 2 | 3);
  }, [mySeatColor]);

  // Build grouped tokens per visual coordinate so overlapping pieces display cleanly side-by-side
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
      key: string;
    }> = [];

    const activeColors = new Set(activeMatch.seats.map((s) => s.color));
    const currentTurnColor = activeMatch.seats[activeMatch.turnIndex]?.color;

    (['red', 'green', 'yellow', 'blue'] as LudoColor[]).forEach((color) => {
      const isInactive = !activeColors.has(color);
      const arr = isInactive ? [-1, -1, -1, -1] : (activeMatch.tokens[color] || [-1, -1, -1, -1]);
      arr.forEach((committedProg, tokenIdx) => {
        const key = `${color}_${tokenIdx}`;
        const stepProg = isInactive ? undefined : steppingTokens[key];
        const progress = typeof stepProg === 'number' ? stepProg : committedProg;
        const [rawRow, rawCol] = getTokenBoardCoords(color, progress, tokenIdx);
        const [row, col] = rotateCoords(rawRow, rawCol, boardRotSteps);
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
        offsetX = Math.cos(angle) * 0.16;
        offsetY = Math.sin(angle) * 0.16;
      }
      return { ...t, renderRow: t.row + offsetY, renderCol: t.col + offsetX, stackCount: count };
    });
  }, [activeMatch, steppingTokens, isMyTurn, movableTokenIndices, boardRotSteps]);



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
        <div className="p-4 bg-gradient-to-l from-indigo-600 via-blue-600 to-violet-600 text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black truncate">
                {isInviteModalHostAllowed ? 'دعوة صديق لطاولة اللودو 🎲' : 'طاولة اللودو'}
              </h3>
              <p className="text-[11px] text-indigo-100">
                المتصلون الآن: {availableOnlineUsers.length} • طاولة {activeMatch ? activeMatch.playerCount : playerCount} لاعبين
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowInvitePicker(false)}
            className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer transition"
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
                            <span>دعوة لودو</span>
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

  if (!activeMatch) {
    return (
      <div
        dir="rtl"
        className={fullWindow ? 'w-full h-full overflow-y-auto overscroll-contain max-w-4xl mx-auto px-3 sm:px-5 pt-3 pb-6 space-y-3.5' : 'space-y-4'}
      >
        {exitConfirmModal}
        {invitePickerModal}

        {/* Setup & Lobby Header Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2.5">
                <LudoRoyalLogo className="w-10 h-10" />
                <span>لعبة اللودو الملكية (2 – 4 لاعبين)</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-300 mt-0.5">
                نرد ثلاثي الأبعاد، حركة خطوة بخطوة على المربعات، تحدي المتصلين أو اللعب ضد البوتات الذكية!
              </p>
            </div>
            {fullWindow && onCloseWindow && (
              <button
                type="button"
                onClick={() => setExitConfirmMode('close_window')}
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-black flex items-center gap-1 shrink-0 cursor-pointer transition active:scale-95"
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
                <span>عدد اللاعبين في الطاولة:</span>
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
                    {cnt} لاعبين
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => startLocalBotGame(playerCount)}
              className="py-3 px-4 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-md active:scale-[0.99] transition cursor-pointer"
            >
              <Cpu className="w-4 h-4" />
              <span>ابدأ فوراً ({playerCount} لاعبين مع بوتات ذكية)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setInviteSearchQuery('');
                setShowInvitePicker(true);
              }}
              className="py-3 px-4 rounded-xl bg-gradient-to-l from-rose-600 via-pink-600 to-indigo-600 hover:brightness-110 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-md active:scale-[0.99] transition cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>إنشاء طاولة أونلاين ودعوة صديق 🎲</span>
            </button>
          </div>

          {/* Clean Compact Ludo Share & Invite Actions */}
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
        </div>

        {/* Quick Invite Online Users Section */}
        <div id="ludo-online-invite-list" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
              <Users className="w-4 h-4 text-emerald-500" />
              <span>ادعُ لاعباً متصلاً الآن ({availableOnlineUsers.length})</span>
            </h3>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              طاولة {playerCount} لاعبين
            </span>
          </div>

          {availableOnlineUsers.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-500 dark:text-slate-400">
              لا يوجد أعضاء متصلون حالياً — يمكنك بدء مباراة سريعة ضد البوتات الذكية بالأعلى!
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-0.5">
              {availableOnlineUsers.slice(0, 16).map((u) => {
                const alreadyInvited = invitedTargetIds.has(u.id);
                return (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AvatarWithFrame user={u} size="xs" showOnlineDot />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-black text-slate-900 dark:text-white break-words whitespace-normal">{u.name}</span>
                          <VerifiedBadge verified={u.verified} size="xs" />
                        </div>
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">متصل الآن</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={alreadyInvited}
                      onClick={() => startOnlineLobbyAndInvite(u, playerCount)}
                      className={`px-2.5 py-1.5 rounded-xl text-white text-[11px] font-black flex items-center gap-1 shrink-0 shadow-xs transition ${
                        alreadyInvited
                          ? 'bg-emerald-600/90 cursor-default'
                          : 'bg-gradient-to-r from-rose-500 to-amber-500 hover:brightness-110 cursor-pointer'
                      }`}
                    >
                      <Send className="w-3 h-3" />
                      <span>{alreadyInvited ? 'بانتظار القبول ⏳' : 'دعوة لودو'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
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
      return <div key={`spacer_${seatColor}`} className="h-[52px] sm:h-[56px]" aria-hidden="true" />;
    }
    const seat = activeMatch.seats[seatIdx];
    const isTurn = activeMatch.status === 'playing' && activeMatch.turnIndex === seatIdx;
    const isSelfSeat = seat.userId === currentUser.id;
    const finishedCount = (activeMatch.tokens[seat.color] || []).filter((p) => p === 56).length;
    const isReacting = visibleReaction && visibleReaction.color === seat.color;

    const matchedAvatar =
      seat.avatar ||
      (isSelfSeat
        ? currentUser.avatar
        : allOnlineUsers.find((u) => u.id === seat.userId)?.avatar) ||
      '';

    const avatarRingMap: Record<LudoColor, string> = {
      red: 'border-rose-400',
      green: 'border-emerald-400',
      yellow: 'border-amber-300',
      blue: 'border-sky-400',
    };

    const avatarBox = (
      <div className={`w-9 h-9 rounded-lg border-2 ${avatarRingMap[seat.color]} shadow-md shrink-0 overflow-hidden bg-slate-900`}>
        {matchedAvatar ? (
          <img
            src={matchedAvatar}
            alt={seat.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : (
          <LudoPortraitSvg isBot={seat.playerType === 'bot'} color={seat.color} />
        )}
      </div>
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

    const diceSlot = isTurn ? (
      canRollThisSeat ? (
        <button
          type="button"
          onClick={() => performDiceRoll(activeMatch)}
          className="relative group shrink-0 overflow-visible cursor-pointer active:scale-95 transition focus:outline-none"
          title="رمي النرد"
        >
          <div className="rounded-xl ring-2 ring-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.9)] animate-pulse overflow-visible">
            <Dice3D compact value={activeMatch.diceValue || 6} rolling={isRolling} />
          </div>
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-full bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 text-[8px] font-black whitespace-nowrap shadow-md border border-white/80">
            رمي
          </span>
        </button>
      ) : (
        <div className="relative shrink-0 overflow-visible">
          <Dice3D compact value={activeMatch.diceValue || 6} rolling={isRolling} />
          {isMyTurn && activeMatch.phase === 'move' && (
            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-full bg-emerald-400 text-slate-950 text-[8px] font-black whitespace-nowrap shadow-md">
              حرّك
            </span>
          )}
        </div>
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

    const micBadgeNextToAvatar = isSelfSeat ? (
      <button
        type="button"
        onClick={toggleLudoMic}
        title={isLudoMicOn ? 'كتم المايك' : 'تشغيل المايك'}
        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition active:scale-90 ${
          isLudoMicOn
            ? 'bg-emerald-500 text-white border-emerald-200 shadow-[0_0_8px_rgba(16,185,129,0.85)]'
            : 'bg-black/35 hover:bg-black/50 text-white/95 border-white/30'
        }`}
      >
        {isLudoMicOn ? <Mic className="w-2.5 h-2.5" /> : <MicOff className="w-2.5 h-2.5" />}
      </button>
    ) : seat.playerType === 'human' ? (
      <span
        className="w-5 h-5 rounded-md bg-black/30 border border-white/20 text-white/80 flex items-center justify-center shrink-0"
        title="مايك اللاعب"
      >
        <MicOff className="w-2.5 h-2.5" />
      </span>
    ) : null;

    return (
      <div
        key={seat.color}
        dir="ltr"
        className={`relative px-1.5 py-1.5 rounded-xl bg-gradient-to-b from-[#0e4ca8] via-[#0a3c8a] to-[#062761] border-2 transition-all flex items-center justify-between gap-1.5 min-w-0 overflow-visible shadow-[0_6px_14px_rgba(0,0,0,0.42),inset_0_1px_1px_rgba(255,255,255,0.28)] ${
          align === 'right' ? 'flex-row-reverse' : 'flex-row'
        } ${
          isTurn
            ? 'border-amber-300 ring-2 ring-amber-300/95 shadow-[0_0_18px_rgba(253,224,71,0.85)] z-20'
            : 'border-amber-300/60 z-10'
        }`}
      >
        {/* Single Deduplicated Comic Speech Bubble */}
        {isReacting && (
          <div
            className={`absolute ${isTopRow ? '-bottom-6' : '-top-6'} ${
              align === 'left' ? 'left-2' : 'right-2'
            } z-50 px-2.5 py-0.5 rounded-full bg-white text-slate-900 border-2 border-amber-400 shadow-xl flex items-center gap-1 whitespace-nowrap pointer-events-none animate-bounce`}
          >
            <span className="text-sm leading-none">{visibleReaction.emoji}</span>
            {visibleReaction.label && <span className="text-[9.5px] font-black">{visibleReaction.label}</span>}
          </div>
        )}

        {/* Avatar + Name + Compact Status Directly Opposite the Dice */}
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
              {micBadgeNextToAvatar}
              <div className="flex items-center gap-0.5 bg-black/35 rounded-md px-1 py-[1px] border border-white/15 shrink-0">
                <span className="w-2.5 h-3 shrink-0 inline-flex">
                  <LudoTeardropPin color={seat.color} uid={`hud_${seat.color}`} />
                </span>
                <span className="text-[8.5px] font-black text-amber-100 tabular-nums leading-none">
                  {finishedCount}/4
                </span>
              </div>
              {isTurn && (
                <span className="px-1 py-[1px] rounded bg-amber-300 text-slate-950 text-[8px] font-black shrink-0 leading-none shadow-xs">
                  {isMyTurn ? 'دورك' : 'يلعب'}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Dice Slot Aligned Directly Opposite Player Avatar & Name */}
        <div className="shrink-0 flex items-center justify-center overflow-visible">
          {diceSlot}
        </div>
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

      {/* Top Action Bar Directly Below App Header ("تحت الهيدر") */}
      <div className="w-full max-w-[450px] mx-auto space-y-1 shrink-0 relative z-40">
        <div className="flex items-center justify-between gap-1.5 bg-[#08235a]/92 border border-amber-300/45 rounded-xl px-1.5 py-1 shadow-md">
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setExitConfirmMode(fullWindow ? 'close_window' : 'leave_match')}
              className="px-2 py-1 rounded-lg bg-rose-500/90 hover:bg-rose-500 text-white text-[10.5px] font-black flex items-center gap-1 cursor-pointer transition active:scale-95"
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
                onClick={() => setShowInvitePicker((v) => !v)}
                title="دعوة أصدقاء"
                className="px-2 py-1 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-[10.5px] font-black flex items-center gap-1 cursor-pointer transition active:scale-95"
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
                  ? 'bg-rose-500/80 text-white border-rose-300'
                  : 'bg-white/12 hover:bg-white/22 text-white border-white/25'
              }`}
            >
              {isLudoSoundMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="flex items-center gap-0.5 overflow-x-auto scrollbar-none min-w-0">
            <span className="text-[10px] font-black text-amber-200 flex items-center px-1 shrink-0">
              <Smile className="w-3.5 h-3.5 text-amber-300" />
            </span>
            {QUICK_EMOTIONS.map((em) => (
              <button
                key={em.emoji}
                type="button"
                onClick={() => handleSendEmotion(em.emoji, em.label)}
                title={em.label}
                className="flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-white/15 active:scale-90 transition cursor-pointer shrink-0"
              >
                <span className="text-base leading-none">{em.emoji}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Slim Match Status / Start Bar (Only during Lobby or Embedded Tab Mode — No Duplicate Action Buttons) */}
        {(!fullWindow || activeMatch.status === 'lobby') && (
          <div className="bg-[#08235a]/90 border border-amber-300/40 rounded-xl px-2.5 py-1.5 shadow-sm flex flex-wrap items-center justify-between gap-2 shrink-0 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <LudoRoyalLogo className="w-7 h-7" />
              <div className="min-w-0">
                <div className="text-xs font-black text-amber-200 flex items-center gap-1.5 truncate">
                  <span>طاولة اللودو ({activeMatch.playerCount} لاعبين)</span>
                  {matchMode === 'online' && (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 text-[9px] font-black border border-emerald-400/40">
                      مباشر
                    </span>
                  )}
                </div>
                <p className="text-[10px] font-bold text-sky-100/90 truncate">
                  {activeMatch.lastActionText || 'استعد للعب!'}
                </p>
              </div>
            </div>

            {activeMatch.status === 'lobby' && activeMatch.hostId === currentUser.id && (
              <button
                type="button"
                onClick={fillEmptySeatsWithBotsAndStart}
                className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white text-[10.5px] font-black flex items-center gap-1 cursor-pointer shadow-xs shrink-0"
              >
                <Sparkles className="w-3 h-3" />
                <span>بدء اللعب الآن</span>
              </button>
            )}
          </div>
        )}
      </div>

      {invitePickerModal}

      {/* Ludo Center Arena: Top 2 Corner HUDs -> Sleek Clean 15x15 Board -> Bottom 2 Corner HUDs (Viewer ALWAYS Bottom-Right) */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-1 py-0.5 w-full max-w-[450px] mx-auto relative overflow-visible">
        {/* Top 2 Corner HUDs */}
        <div dir="ltr" className="w-full grid grid-cols-2 gap-1.5 sm:gap-2 shrink-0 overflow-visible">
          {renderCornerSeatPod(topLeftSeatColor, 'left', true)}
          {renderCornerSeatPod(topRightSeatColor, 'right', true)}
        </div>

        {/* Clean Crisp 15x15 Ludo Board */}
        <div
          dir="ltr"
          style={
            fullWindow
              ? {
                  width:
                    activeMatch.status === 'lobby'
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
          {/* Memoized Static 15x15 Board (rotated cleanly per viewer) */}
          <LudoStaticBoard rotSteps={boardRotSteps} />

              {/* Unclipped Game Pieces Layer (GPU 60fps transitions) */}
              {positionedTokens.map((token) => {
                const meta = COLOR_META[token.color];
                const widthPct = token.stackCount > 1 ? 6.2 : 7.4;
                const heightPct = token.stackCount > 1 ? 6.8 : 8.2;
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
                      top: `${((token.renderRow + 0.5) / 15) * 100}%`,
                      left: `${((token.renderCol + 0.5) / 15) * 100}%`,
                      width: `${widthPct}%`,
                      height: `${heightPct}%`,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-[62%] bg-transparent p-0 border-0 flex items-center justify-center will-change-transform ${
                      token.isInactiveSeat
                        ? 'z-10 opacity-55 pointer-events-none grayscale-[15%]'
                        : token.isStepActive
                        ? 'z-40 scale-125 -translate-y-[74%] transition-[top,left,transform] duration-[175ms] ease-linear drop-shadow-[0_10px_12px_rgba(0,0,0,0.5)]'
                        : token.isMovable
                        ? 'z-30 scale-120 animate-bounce cursor-pointer transition-[top,left,transform] duration-200 ease-out drop-shadow-[0_0_10px_rgba(250,204,21,0.95)]'
                        : 'z-20 cursor-default transition-[top,left,transform] duration-200 ease-out'
                    }`}
                    aria-label={`حجر ${meta.label}`}
                  >
                    <LudoTeardropPin
                      color={token.color}
                      uid={token.key}
                      highlighted={token.isMovable || token.isStepActive}
                    />
                  </button>
                );
              })}

              {/* Ephemeral On-Board Celebration Burst (Star Safe Square / Home Goal / Capture) */}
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

        {/* Bottom 2 Corner HUDs (Viewer's own avatar & name ALWAYS Bottom-Right) */}
        <div dir="ltr" className="w-full grid grid-cols-2 gap-1.5 sm:gap-2 shrink-0 overflow-visible">
          {renderCornerSeatPod(bottomLeftSeatColor, 'left', false)}
          {renderCornerSeatPod(bottomRightSeatColor, 'right', false)}
        </div>
      </div>

      {/* Bottom Victory Banner & Quick Phrases ("عبارات للناس") Only */}
      <div className="w-full max-w-[450px] mx-auto space-y-1 shrink-0 overflow-visible relative z-30">
        {activeMatch.status === 'finished' && (
          <div className="w-full p-2 rounded-2xl bg-gradient-to-r from-amber-500 via-rose-500 to-pink-600 text-white flex items-center justify-between gap-2 shadow-xl border border-amber-200/70">
            <div className="flex items-center gap-2 min-w-0">
              <Crown className="w-5 h-5 text-yellow-200 shrink-0" />
              <span className="text-xs sm:text-sm font-black truncate">
                انتهت الجولة! الفائز: {activeMatch.winnerName} (+50 🪙)
              </span>
            </div>
            <button
              type="button"
              onClick={handleExitMatch}
              className="px-3 py-1 rounded-xl bg-white text-rose-700 text-xs font-black flex items-center gap-1 cursor-pointer shrink-0 shadow-sm"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>جولة جديدة</span>
            </button>
          </div>
        )}

        {/* Quick Arabic Taunt & Chat Phrases ("عبارات للناس") */}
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
