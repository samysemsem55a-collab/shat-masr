import { LudoColor } from './types';

// 52 clockwise main track coordinates [row, col] on a 15x15 Ludo board (0-indexed)
export const MAIN_TRACK_COORDS: [number, number][] = [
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

export const START_TRACK_INDEX: Record<LudoColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const HOME_STRETCH_COORDS: Record<LudoColor, [number, number][]> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

export const SAFE_TRACK_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);
export const STAR_ONLY_INDICES = new Set<number>([8, 21, 34, 47]);

export const YARD_SLOTS: Record<LudoColor, [number, number][]> = {
  red: [[1.6, 1.6], [1.6, 3.4], [3.4, 1.6], [3.4, 3.4]],
  green: [[1.6, 10.6], [1.6, 12.4], [3.4, 10.6], [3.4, 12.4]],
  yellow: [[10.6, 10.6], [10.6, 12.4], [12.4, 10.6], [12.4, 12.4]],
  blue: [[10.6, 1.6], [10.6, 3.4], [12.4, 1.6], [12.4, 3.4]],
};

export const GOAL_SLOTS: Record<LudoColor, [number, number]> = {
  red: [7, 6.15],
  green: [6.15, 7],
  yellow: [7, 7.85],
  blue: [7.85, 7],
};

export const COLOR_META: Record<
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

export const CLOCKWISE_COLORS: LudoColor[] = ['red', 'green', 'yellow', 'blue'];

export const QUICK_EMOTIONS: Array<{ emoji: string; label: string }> = [
  { emoji: '😂', label: 'ضحك' },
  { emoji: '🔥', label: 'حماس' },
  { emoji: '😎', label: 'رايق' },
  { emoji: '😭', label: 'لااا' },
  { emoji: '👏', label: 'عاش' },
  { emoji: '🤩', label: 'جامد' },
  { emoji: '😡', label: 'هنتقم' },
  { emoji: '🎯', label: 'قناص' },
];

export const QUICK_LUDO_PHRASES: Array<{ emoji: string; text: string }> = [
  { emoji: '😎', text: 'العب هكسبك!' },
  { emoji: '🔥', text: 'يلا بينا 🔥' },
  { emoji: '😉', text: 'مفاجأة قريبة' },
  { emoji: '🎲', text: 'دوري أنا' },
  { emoji: '👏', text: 'عاش يا بطل' },
  { emoji: '😂', text: 'حظك حلو!' },
];

export const DICE_DOTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export const DICE_FACE_ROTATION: Record<number, string> = {
  1: 'rotateX(0deg) rotateY(0deg)',
  2: 'rotateX(0deg) rotateY(-90deg)',
  3: 'rotateX(-90deg) rotateY(0deg)',
  4: 'rotateX(90deg) rotateY(0deg)',
  5: 'rotateX(0deg) rotateY(90deg)',
  6: 'rotateX(0deg) rotateY(180deg)',
};

export function getSeatColorsForCount(count: 1 | 2 | 3 | 4): LudoColor[] {
  if (count === 1) return ['red'];
  if (count === 2) return ['red', 'yellow'];
  if (count === 3) return ['red', 'green', 'yellow'];
  return ['red', 'green', 'yellow', 'blue'];
}

export function findNearestSafeJumpProgress(color: LudoColor, currentProgress: number): number | null {
  if (currentProgress === -1) return 0;
  if (currentProgress < 0 || currentProgress >= 47) return null;
  for (let p = currentProgress + 1; p <= 50; p++) {
    const gIdx = getGlobalTrackIndex(color, p);
    if (gIdx !== null && SAFE_TRACK_INDICES.has(gIdx)) {
      return p;
    }
  }
  return null;
}

export function createInitialTokens(): Record<LudoColor, number[]> {
  return {
    red: [-1, -1, -1, -1],
    green: [-1, -1, -1, -1],
    yellow: [-1, -1, -1, -1],
    blue: [-1, -1, -1, -1],
  };
}

export function getGlobalTrackIndex(color: LudoColor, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (START_TRACK_INDEX[color] + progress) % 52;
}

export function getTokenBoardCoords(color: LudoColor, progress: number, tokenIdx: number): [number, number] {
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

export function getMovableTokenIndices(tokens: number[], dice: number): number[] {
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

export function pickBestBotMove(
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

export function getBoardCellMeta(r: number, c: number) {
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

export function rotateCoords(r: number, c: number, steps: 0 | 1 | 2 | 3): [number, number] {
  if (steps === 0) return [r, c];
  if (steps === 1) return [c, 14 - r];
  if (steps === 2) return [14 - r, 14 - c];
  return [14 - c, r];
}

export function buildFallbackLudoUser(params: {
  id: string;
  name: string;
  avatar?: string;
  role?: import('../../types/chat').User['role'];
  vipBadge?: string;
  country?: string;
  countryFlag?: string;
}): import('../../types/chat').User {
  return {
    id: params.id,
    name: params.name || 'عضو شات مصر',
    username: params.id,
    avatar: params.avatar || '',
    bio: '',
    country: params.country || 'مصر',
    countryFlag: params.countryFlag || '🇪🇬',
    role: params.role || 'member',
    coins: 0,
    earningsEgp: 0,
    earningsUsd: 0,
    vipBadge: params.vipBadge || '',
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
}

