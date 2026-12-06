import { User, UserRole } from '../types/chat';

export const PRIVILEGED_ROLES: UserRole[] = [
  'owner',
  'super_admin',
  'admin',
  'vip_diamond',
  'vip_gold',
  'vip_silver',
  'vip_bronze',
];

export function hasPrivilegedRank(role?: string | UserRole): boolean {
  if (!role) return false;
  return PRIVILEGED_ROLES.includes(role as UserRole);
}

export type RankTierKey =
  | 'owner'
  | 'super_admin'
  | 'admin'
  | 'vip_diamond'
  | 'vip_gold'
  | 'vip_silver'
  | 'vip_bronze'
  | 'member';

export interface RankFrameTheme {
  primary: string;
  secondary: string;
  highlight: string;
  deepShade: string;
  gemColor: string;
  auraRgba: string;
  crestKind: 'crown' | 'star' | 'shield' | 'diamond' | 'laurel' | 'moon' | 'flame';
}

export const RANK_FRAME_THEMES: Record<Exclude<RankTierKey, 'member'>, RankFrameTheme> = {
  vip_bronze: {
    primary: '#9a3412',
    secondary: '#f97316',
    highlight: '#ffedd5',
    deepShade: '#431407',
    gemColor: '#fb923c',
    auraRgba: 'rgba(234, 88, 12, 0.44)',
    crestKind: 'flame',
  },
  vip_silver: {
    primary: '#475569',
    secondary: '#e2e8f0',
    highlight: '#ffffff',
    deepShade: '#1e293b',
    gemColor: '#bae6fd',
    auraRgba: 'rgba(148, 163, 184, 0.5)',
    crestKind: 'moon',
  },
  vip_gold: {
    primary: '#b45309',
    secondary: '#facc15',
    highlight: '#fefce8',
    deepShade: '#713f12',
    gemColor: '#10b981',
    auraRgba: 'rgba(245, 158, 11, 0.52)',
    crestKind: 'laurel',
  },
  vip_diamond: {
    primary: '#0284c7',
    secondary: '#38bdf8',
    highlight: '#f0f9ff',
    deepShade: '#0c4a6e',
    gemColor: '#22d3ee',
    auraRgba: 'rgba(14, 165, 233, 0.55)',
    crestKind: 'diamond',
  },
  admin: {
    primary: '#1d4ed8',
    secondary: '#60a5fa',
    highlight: '#fef3c7',
    deepShade: '#172554',
    gemColor: '#f59e0b',
    auraRgba: 'rgba(37, 99, 235, 0.52)',
    crestKind: 'shield',
  },
  super_admin: {
    primary: '#9f1239',
    secondary: '#fb7185',
    highlight: '#fef08a',
    deepShade: '#4c0519',
    gemColor: '#f43f5e',
    auraRgba: 'rgba(225, 29, 72, 0.54)',
    crestKind: 'star',
  },
  owner: {
    primary: '#991b1b',
    secondary: '#f59e0b',
    highlight: '#fef9c3',
    deepShade: '#450a0a',
    gemColor: '#ef4444',
    auraRgba: 'rgba(245, 158, 11, 0.62)',
    crestKind: 'crown',
  },
};

export interface RankDisplayMeta {
  tierKey: RankTierKey;
  isPrivileged: boolean;
  isLeadership: boolean;
  crownColor: string;
  label: string;
  shortIcon: string;
  badgeClass: string;
  nameColorClass: string;
  nameColorDarkClass: string;
  nameFontClass: string;
  namePillClass: string;
  namePillDarkClass: string;
  msgBgClass: string;
  msgBgDarkClass: string;
  msgBorderClass: string;
  frameGradient: string;
  frameAnimationClass: string;
  ringGlowClass: string;
  joinBannerClass: string;
  joinDotColor: string;
}

export function getRankDisplayMeta(role?: UserRole | string, vipBadge?: string): RankDisplayMeta {
  switch (role) {
    case 'owner':
      return {
        tierKey: 'owner',
        isPrivileged: true,
        isLeadership: true,
        crownColor: '#f59e0b',
        label: vipBadge && !vipBadge.includes('زائر') ? vipBadge : 'المالك الحصري 👑',
        shortIcon: '👑',
        badgeClass: 'bg-gradient-to-r from-amber-500/95 via-red-600/95 to-yellow-500/95 text-white border-amber-300/90 shadow-2xs',
        nameColorClass: 'featured-name-shimmer featured-shimmer-owner font-black text-amber-800',
        nameColorDarkClass: 'featured-name-shimmer featured-shimmer-owner font-black text-amber-300',
        nameFontClass: 'font-rank-amiri',
        namePillClass: 'bg-amber-100/75 border border-amber-300/80 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-amber-500/15 border border-amber-400/45 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: 'conic-gradient(from 0deg, #b45309, #f59e0b, #dc2626, #fde047, #991b1b, #b45309)',
        frameAnimationClass: 'vip-frame-spin',
        ringGlowClass: 'vip-owner-glow',
        joinBannerClass: 'bg-gradient-to-r from-[#2a0808]/95 via-[#7f1d1d]/95 to-[#92400e]/95 border-amber-400/90 text-amber-50 shadow-[0_8px_24px_rgba(220,38,38,0.42)]',
        joinDotColor: '#fbbf24',
      };
    case 'super_admin':
      return {
        tierKey: 'super_admin',
        isPrivileged: true,
        isLeadership: true,
        crownColor: '#dc2626',
        label: vipBadge && !vipBadge.includes('زائر') ? vipBadge : 'مراقب سوبر ⚡',
        shortIcon: '⚡',
        badgeClass: 'bg-gradient-to-r from-red-700/95 via-rose-600/95 to-amber-500/95 text-white border-rose-300/80 shadow-2xs',
        nameColorClass: 'featured-name-shimmer featured-shimmer-super font-black text-rose-700',
        nameColorDarkClass: 'featured-name-shimmer featured-shimmer-super font-black text-rose-300',
        nameFontClass: 'font-rank-reemkufi',
        namePillClass: 'bg-rose-100/70 border border-rose-300/70 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-rose-500/15 border border-rose-400/45 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: 'conic-gradient(from 0deg, #991b1b, #ef4444, #f97316, #fbbf24, #991b1b)',
        frameAnimationClass: 'vip-frame-spin',
        ringGlowClass: 'vip-super-glow',
        joinBannerClass: 'bg-gradient-to-r from-[#450a0a]/95 via-[#991b1b]/95 to-[#b45309]/95 border-rose-400/85 text-rose-50 shadow-[0_6px_20px_rgba(225,29,72,0.38)]',
        joinDotColor: '#fb7185',
      };
    case 'admin':
      return {
        tierKey: 'admin',
        isPrivileged: true,
        isLeadership: true,
        crownColor: '#1d4ed8',
        label: vipBadge && !vipBadge.includes('زائر') ? vipBadge : 'مشرف عام 🛡️',
        shortIcon: '🛡️',
        badgeClass: 'bg-gradient-to-r from-blue-800/95 via-indigo-600/95 to-amber-500/90 text-white border-sky-300/85 shadow-2xs',
        nameColorClass: 'featured-name-shimmer featured-shimmer-admin font-black text-indigo-700',
        nameColorDarkClass: 'featured-name-shimmer featured-shimmer-admin font-black text-sky-300',
        nameFontClass: 'font-rank-readex',
        namePillClass: 'bg-sky-100/75 border border-sky-300/70 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-sky-500/15 border border-sky-400/45 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: 'conic-gradient(from 0deg, #1e3a8a, #2563eb, #f59e0b, #60a5fa, #1e3a8a)',
        frameAnimationClass: 'vip-frame-spin',
        ringGlowClass: 'vip-admin-glow',
        joinBannerClass: 'bg-gradient-to-r from-[#0f172a]/95 via-[#1e3a8a]/95 to-[#1d4ed8]/95 border-sky-400/85 text-sky-50 shadow-[0_6px_20px_rgba(37,99,235,0.35)]',
        joinDotColor: '#38bdf8',
      };
    case 'vip_diamond':
      return {
        tierKey: 'vip_diamond',
        isPrivileged: true,
        isLeadership: false,
        crownColor: '#0284c7',
        label: vipBadge && !vipBadge.includes('زائر') ? vipBadge : 'ماسي VIP 💎',
        shortIcon: '💎',
        badgeClass: 'bg-gradient-to-r from-cyan-500/95 via-sky-500/95 to-blue-600/95 text-white border-cyan-200/90 shadow-2xs',
        nameColorClass: 'diamond-shimmer-name featured-name-shimmer featured-shimmer-diamond font-black text-cyan-700',
        nameColorDarkClass: 'diamond-shimmer-name featured-name-shimmer featured-shimmer-diamond font-black text-cyan-300',
        nameFontClass: 'font-rank-reemkufi',
        namePillClass: 'bg-cyan-100/75 border border-cyan-300/70 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-cyan-500/15 border border-cyan-400/45 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: 'conic-gradient(from 0deg, #0369a1, #38bdf8, #e0f2fe, #0ea5e9, #0369a1)',
        frameAnimationClass: 'vip-frame-spin',
        ringGlowClass: 'vip-diamond-glow',
        joinBannerClass: 'bg-gradient-to-r from-[#082f49]/95 via-[#0369a1]/95 to-[#0284c7]/95 border-cyan-300/85 text-cyan-50 shadow-[0_6px_18px_rgba(14,165,233,0.32)]',
        joinDotColor: '#67e8f9',
      };
    case 'vip_gold':
      return {
        tierKey: 'vip_gold',
        isPrivileged: true,
        isLeadership: false,
        crownColor: '#eab308',
        label: vipBadge && !vipBadge.includes('زائر') ? vipBadge : 'ذهبي VIP 👑',
        shortIcon: '👑',
        badgeClass: 'bg-gradient-to-r from-amber-500/95 via-yellow-400/95 to-emerald-600/90 text-slate-950 border-amber-300/90 shadow-2xs',
        nameColorClass: 'featured-name-shimmer featured-shimmer-gold font-black text-amber-700',
        nameColorDarkClass: 'featured-name-shimmer featured-shimmer-gold font-black text-yellow-300',
        nameFontClass: 'font-rank-amiri',
        namePillClass: 'bg-amber-100/75 border border-amber-300/70 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-amber-500/15 border border-amber-400/40 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: 'conic-gradient(from 0deg, #b45309, #facc15, #10b981, #fde047, #b45309)',
        frameAnimationClass: 'vip-frame-spin',
        ringGlowClass: 'vip-gold-glow',
        joinBannerClass: 'bg-gradient-to-r from-[#451a03]/95 via-[#92400e]/95 to-[#065f46]/95 border-amber-300/85 text-amber-50 shadow-[0_5px_16px_rgba(245,158,11,0.32)]',
        joinDotColor: '#facc15',
      };
    case 'vip_silver':
      return {
        tierKey: 'vip_silver',
        isPrivileged: true,
        isLeadership: false,
        crownColor: '#cbd5e1',
        label: vipBadge && !vipBadge.includes('زائر') ? vipBadge : 'فضي VIP 🥈',
        shortIcon: '🥈',
        badgeClass: 'bg-gradient-to-r from-slate-400 via-slate-200 to-slate-500 text-slate-900 border-white/90 shadow-2xs',
        nameColorClass: 'featured-name-shimmer featured-shimmer-silver font-black text-purple-800',
        nameColorDarkClass: 'featured-name-shimmer featured-shimmer-silver font-black text-purple-200',
        nameFontClass: 'font-rank-tajawal',
        namePillClass: 'bg-purple-100/75 border border-purple-300/80 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-purple-500/20 border border-purple-300/40 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: 'conic-gradient(from 0deg, #64748b, #f8fafc, #94a3b8, #e2e8f0, #64748b)',
        frameAnimationClass: 'vip-frame-spin-slow',
        ringGlowClass: 'vip-silver-glow',
        joinBannerClass: 'bg-gradient-to-r from-slate-800/95 via-slate-600/95 to-slate-700/95 border-slate-300/85 text-slate-50 shadow-[0_5px_14px_rgba(148,163,184,0.3)]',
        joinDotColor: '#e2e8f0',
      };
    case 'vip_bronze':
      return {
        tierKey: 'vip_bronze',
        isPrivileged: true,
        isLeadership: false,
        crownColor: '#c2410c',
        label: vipBadge && !vipBadge.includes('زائر') ? vipBadge : 'برونزي VIP 🥉',
        shortIcon: '🔥',
        badgeClass: 'bg-gradient-to-r from-orange-700/95 via-amber-700/95 to-orange-500/95 text-white border-orange-300/80 shadow-2xs',
        nameColorClass: 'featured-name-shimmer featured-shimmer-bronze font-black text-orange-700',
        nameColorDarkClass: 'featured-name-shimmer featured-shimmer-bronze font-black text-orange-300',
        nameFontClass: 'font-rank-readex',
        namePillClass: 'bg-orange-100/70 border border-orange-300/70 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-orange-500/15 border border-orange-400/40 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: 'conic-gradient(from 0deg, #7c2d12, #ea580c, #fb923c, #9a3412, #7c2d12)',
        frameAnimationClass: 'vip-frame-spin-slow',
        ringGlowClass: 'vip-bronze-glow',
        joinBannerClass: 'bg-gradient-to-r from-[#431407]/95 via-[#9a3412]/95 to-[#c2410c]/95 border-orange-300/80 text-orange-50 shadow-[0_5px_14px_rgba(234,88,12,0.3)]',
        joinDotColor: '#fb923c',
      };
    default:
      // Distinct font & legible color for verified Google members vs plain guests ("زائر")
      return {
        tierKey: 'member',
        isPrivileged: false,
        isLeadership: false,
        crownColor: '',
        label: role === 'guest' ? 'زائر' : 'عضو',
        shortIcon: '',
        badgeClass: '',
        nameColorClass: role === 'guest' ? 'text-slate-600 dark:text-slate-400 font-bold' : 'text-emerald-700 dark:text-emerald-300 font-extrabold',
        nameColorDarkClass: role === 'guest' ? 'text-slate-400 font-bold' : 'text-emerald-300 font-extrabold',
        nameFontClass: role === 'guest' ? 'font-rank-tajawal' : 'font-rank-cairo',
        namePillClass: '',
        namePillDarkClass: '',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: '',
        frameAnimationClass: '',
        ringGlowClass: '',
        joinBannerClass: '',
        joinDotColor: '',
      };
  }
}

export interface ProfileBannerPreset {
  id: string;
  label: string;
  preview: string;
  style: string;
}

export const PROFILE_BANNER_PRESETS: ProfileBannerPreset[] = [
  {
    id: 'royal_gold',
    label: 'فخامة ذهبية ملكية 👑',
    preview: 'linear-gradient(135deg, #1e1b4b 0%, #4c1d95 45%, #b45309 100%)',
    style: 'linear-gradient(135deg, #1e1b4b 0%, #4c1d95 45%, #b45309 100%)',
  },
  {
    id: 'nile_night',
    label: 'ليل القاهرة الساحر 🌙',
    preview: 'linear-gradient(135deg, #090d16 0%, #1d4ed8 55%, #06b6d4 100%)',
    style: 'linear-gradient(135deg, #090d16 0%, #1d4ed8 55%, #06b6d4 100%)',
  },
  {
    id: 'crimson_velvet',
    label: 'مخمل قرمزي فاخر 🌹',
    preview: 'linear-gradient(135deg, #3b0764 0%, #9f1239 55%, #f59e0b 100%)',
    style: 'linear-gradient(135deg, #3b0764 0%, #9f1239 55%, #f59e0b 100%)',
  },
  {
    id: 'diamond_aurora',
    label: 'شفق الألماس 💎',
    preview: 'linear-gradient(135deg, #0f172a 0%, #0e7490 50%, #7c3aed 100%)',
    style: 'linear-gradient(135deg, #0f172a 0%, #0e7490 50%, #7c3aed 100%)',
  },
  {
    id: 'emerald_oasis',
    label: 'واحة الزمرد 🌿',
    preview: 'linear-gradient(135deg, #064e3b 0%, #059669 50%, #eab308 100%)',
    style: 'linear-gradient(135deg, #064e3b 0%, #059669 50%, #eab308 100%)',
  },
];

export function resolveBannerStyle(bannerValue?: string): React.CSSProperties | undefined {
  if (!bannerValue) return undefined;
  const trimmed = bannerValue.trim();
  if (!trimmed) return undefined;
  const preset = PROFILE_BANNER_PRESETS.find((p) => p.id === trimmed);
  if (preset) {
    return { backgroundImage: preset.style, backgroundSize: 'cover', backgroundPosition: 'center' };
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/') || trimmed.startsWith('data:image/')) {
    return { backgroundImage: `url("${trimmed}")`, backgroundSize: 'cover', backgroundPosition: 'center' };
  }
  if (trimmed.startsWith('linear-gradient') || trimmed.startsWith('radial-gradient') || trimmed.startsWith('#')) {
    return { background: trimmed };
  }
  return undefined;
}

export function getLeaderboardScore(u: User): number {
  return (Number(u.ratingPoints) || 0) + Math.floor((Number(u.coins) || 0) / 25) + (Number(u.giftsReceivedCount) || 0) * 15;
}
