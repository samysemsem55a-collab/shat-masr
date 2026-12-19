import { User, UserRole } from '../types/chat';

export const VALID_USER_ROLES: UserRole[] = [
  'owner',
  'admin',
  'vip_diamond',
  'vip_gold',
  'vip_silver',
  'vip_bronze',
  'member',
  'guest',
];

export const PAID_VIP_ROLES: UserRole[] = [
  'vip_bronze',
  'vip_silver',
  'vip_gold',
  'vip_diamond',
];

export const PRIVILEGED_ROLES: UserRole[] = [
  'owner',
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

export function isPaidMembershipRole(role?: string | UserRole): boolean {
  if (!role) return false;
  return PAID_VIP_ROLES.includes(role as UserRole) || role === 'admin' || role === 'owner';
}

export function isStrictPaidVipRole(role?: string | UserRole): boolean {
  if (!role) return false;
  return PAID_VIP_ROLES.includes(role as UserRole);
}

export type RankTierKey =
  | 'owner'
  | 'admin'
  | 'vip_diamond'
  | 'vip_gold'
  | 'vip_silver'
  | 'vip_bronze'
  | 'member'
  | 'guest';

export interface RankFrameTheme {
  gradient: string;
  innerRing: string;
  glowRgba: string;
  badgeIcon: string;
  badgeBgClass: string;
  animatedShimmer?: boolean;
}

export const RANK_FRAME_THEMES: Record<RankTierKey, RankFrameTheme> = {
  owner: {
    gradient: 'conic-gradient(from 0deg, #09090b 0%, #7c2d12 9%, #f59e0b 18%, #fff1a8 27%, #b45309 39%, #ffdf70 50%, #713f12 62%, #fbbf24 76%, #fff7cc 88%, #09090b 100%)',
    innerRing: '#ffd700',
    glowRgba: 'rgba(255, 190, 45, 0.88)',
    badgeIcon: '👑',
    badgeBgClass: 'bg-gradient-to-br from-amber-300 via-yellow-500 to-amber-700 text-slate-950 border-amber-100',
    animatedShimmer: true,
  },
  admin: {
    gradient: 'conic-gradient(from 0deg, #071a3d 0%, #075985 13%, #7dd3fc 25%, #ffffff 34%, #2563eb 47%, #0c4a6e 61%, #93c5fd 76%, #1e3a8a 89%, #071a3d 100%)',
    innerRing: '#42a5f5',
    glowRgba: 'rgba(56, 189, 248, 0.78)',
    badgeIcon: '🛡️',
    badgeBgClass: 'bg-gradient-to-br from-blue-900 via-sky-500 to-indigo-700 text-white border-sky-200',
    animatedShimmer: true,
  },
  vip_diamond: {
    gradient: 'conic-gradient(from 0deg, #083344 0%, #22d3ee 14%, #ffffff 25%, #a5f3fc 38%, #0891b2 50%, #ecfeff 63%, #67e8f9 77%, #155e75 89%, #083344 100%)',
    innerRing: '#00e5ff',
    glowRgba: 'rgba(34, 211, 238, 0.82)',
    badgeIcon: '💎',
    badgeBgClass: 'bg-gradient-to-br from-cyan-400 via-sky-200 to-cyan-600 text-slate-950 border-white',
    animatedShimmer: true,
  },
  vip_gold: {
    gradient: 'conic-gradient(from 0deg, #713f12 0%, #facc15 13%, #fff7cc 25%, #d97706 38%, #fef08a 50%, #a16207 64%, #fde68a 78%, #92400e 90%, #713f12 100%)',
    innerRing: '#ffd700',
    glowRgba: 'rgba(245, 158, 11, 0.76)',
    badgeIcon: '⭐',
    badgeBgClass: 'bg-gradient-to-br from-yellow-300 via-amber-500 to-yellow-700 text-slate-950 border-amber-100',
    animatedShimmer: true,
  },
  vip_silver: {
    gradient: 'conic-gradient(from 0deg, #334155 0%, #f8fafc 15%, #94a3b8 28%, #ffffff 40%, #64748b 53%, #e2e8f0 66%, #475569 79%, #f8fafc 91%, #334155 100%)',
    innerRing: '#e2e8f0',
    glowRgba: 'rgba(226, 232, 240, 0.78)',
    badgeIcon: '🥈',
    badgeBgClass: 'bg-gradient-to-br from-slate-200 via-white to-slate-400 text-slate-900 border-white',
    animatedShimmer: true,
  },
  vip_bronze: {
    gradient: 'conic-gradient(from 0deg, #431407 0%, #fdba74 14%, #9a3412 27%, #ffedd5 39%, #c2410c 52%, #7c2d12 65%, #fed7aa 78%, #b45309 90%, #431407 100%)',
    innerRing: '#cd7f32',
    glowRgba: 'rgba(217, 119, 6, 0.76)',
    badgeIcon: '🥉',
    badgeBgClass: 'bg-gradient-to-br from-amber-700 via-orange-400 to-amber-900 text-white border-amber-200',
    animatedShimmer: true,
  },
  member: {
    gradient: 'linear-gradient(135deg, #cbd5e1, #94a3b8)',
    innerRing: '#cbd5e1',
    glowRgba: 'transparent',
    badgeIcon: '',
    badgeBgClass: '',
    animatedShimmer: false,
  },
  guest: {
    gradient: 'linear-gradient(135deg, #cbd5e1, #94a3b8)',
    innerRing: '#cbd5e1',
    glowRgba: 'transparent',
    badgeIcon: '',
    badgeBgClass: '',
    animatedShimmer: false,
  },
};

export interface UsernameOrnaments {
  prefix: string;
  suffix: string;
  wrapperClass: string;
}

export function getUsernameOrnaments(role?: UserRole | string): UsernameOrnaments {
  switch (role) {
    case 'owner':
      return { prefix: '♛ ', suffix: ' ✦', wrapperClass: 'font-black tracking-tight owner-chat-text-shimmer' };
    case 'admin':
      return { prefix: '✦ ', suffix: ' 🛡', wrapperClass: 'font-black featured-name-shimmer featured-shimmer-admin' };
    case 'vip_diamond':
      return { prefix: '◆ ', suffix: ' ❄', wrapperClass: 'font-black featured-name-shimmer featured-shimmer-diamond' };
    case 'vip_gold':
      return { prefix: '✧ ', suffix: ' ✨', wrapperClass: 'font-black featured-name-shimmer featured-shimmer-gold' };
    case 'vip_silver':
      return { prefix: '◇ ', suffix: '', wrapperClass: 'font-extrabold featured-name-shimmer featured-shimmer-silver' };
    case 'vip_bronze':
      return { prefix: '◈ ', suffix: '', wrapperClass: 'font-extrabold featured-name-shimmer featured-shimmer-bronze' };
    case 'member':
      return { prefix: '', suffix: '', wrapperClass: 'font-bold' };
    default:
      return { prefix: '', suffix: '', wrapperClass: 'font-semibold' };
  }
}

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
  profileHeaderClass: string;
}

export function getRankDisplayMeta(role?: UserRole | string, vipBadge?: string): RankDisplayMeta {
  switch (role) {
    case 'owner':
      return {
        tierKey: 'owner',
        isPrivileged: true,
        isLeadership: true,
        crownColor: '#ffd700',
        label: vipBadge && !vipBadge.includes('زائر') && !vipBadge.includes('سوبر') ? vipBadge : 'المالك 👑',
        shortIcon: '👑',
        badgeClass: 'bg-gradient-to-r from-zinc-950 via-amber-600 to-yellow-500 text-amber-50 border-amber-300/90 shadow-2xs',
        nameColorClass: 'owner-chat-text-shimmer font-black text-amber-800',
        nameColorDarkClass: 'owner-chat-text-shimmer font-black text-amber-300',
        nameFontClass: 'font-rank-amiri',
        namePillClass: 'bg-amber-100/80 border border-amber-300/80 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-amber-500/20 border border-amber-400/50 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: RANK_FRAME_THEMES.owner.gradient,
        frameAnimationClass: 'vip-frame-spin',
        ringGlowClass: 'vip-owner-glow',
        joinBannerClass: 'bg-gradient-to-r from-[#09090b]/95 via-[#78350f]/95 to-[#b45309]/95 border-amber-400/90 text-amber-50 shadow-[0_8px_24px_rgba(245,158,11,0.42)]',
        joinDotColor: '#ffd700',
        profileHeaderClass: 'from-zinc-950 via-amber-900 to-yellow-700 text-amber-50 border-amber-400/40',
      };
    case 'admin':
      return {
        tierKey: 'admin',
        isPrivileged: true,
        isLeadership: true,
        crownColor: '#42a5f5',
        label: vipBadge && !vipBadge.includes('زائر') && !vipBadge.includes('سوبر') ? vipBadge : 'مشرف عام 🛡️',
        shortIcon: '🛡️',
        badgeClass: 'bg-gradient-to-r from-[#0D47A1] via-[#1976D2] to-[#42A5F5] text-white border-sky-200/90 shadow-2xs',
        nameColorClass: 'featured-name-shimmer featured-shimmer-admin font-black text-[#0D47A1]',
        nameColorDarkClass: 'featured-name-shimmer featured-shimmer-admin font-black text-sky-300',
        nameFontClass: 'font-rank-readex',
        namePillClass: 'bg-sky-100/80 border border-sky-300/75 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-sky-500/15 border border-sky-400/45 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: RANK_FRAME_THEMES.admin.gradient,
        frameAnimationClass: 'vip-frame-spin',
        ringGlowClass: 'vip-admin-glow',
        joinBannerClass: 'bg-gradient-to-r from-[#0f172a]/95 via-[#0D47A1]/95 to-[#1976D2]/95 border-sky-400/85 text-sky-50 shadow-[0_6px_20px_rgba(37,99,235,0.35)]',
        joinDotColor: '#42a5f5',
        profileHeaderClass: 'from-[#0D47A1] via-[#1565C0] to-[#42A5F5] text-white border-sky-300/35',
      };
    case 'vip_diamond':
      return {
        tierKey: 'vip_diamond',
        isPrivileged: true,
        isLeadership: false,
        crownColor: '#00e5ff',
        label: vipBadge && !vipBadge.includes('زائر') ? vipBadge : 'ماسي VIP 💎',
        shortIcon: '💎',
        badgeClass: 'bg-gradient-to-r from-cyan-500 via-sky-400 to-blue-600 text-white border-cyan-200/90 shadow-2xs',
        nameColorClass: 'diamond-shimmer-name featured-name-shimmer featured-shimmer-diamond font-black text-cyan-700',
        nameColorDarkClass: 'diamond-shimmer-name featured-name-shimmer featured-shimmer-diamond font-black text-cyan-300',
        nameFontClass: 'font-rank-reemkufi',
        namePillClass: 'bg-cyan-100/80 border border-cyan-300/75 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-cyan-500/15 border border-cyan-400/45 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: RANK_FRAME_THEMES.vip_diamond.gradient,
        frameAnimationClass: 'vip-frame-spin',
        ringGlowClass: 'vip-diamond-glow',
        joinBannerClass: 'bg-gradient-to-r from-[#082f49]/95 via-[#0369a1]/95 to-[#00b8d4]/95 border-cyan-300/85 text-cyan-50 shadow-[0_6px_18px_rgba(0,229,255,0.32)]',
        joinDotColor: '#00e5ff',
        profileHeaderClass: 'from-cyan-700 via-sky-600 to-teal-500 text-white border-cyan-300/40',
      };
    case 'vip_gold':
      return {
        tierKey: 'vip_gold',
        isPrivileged: true,
        isLeadership: false,
        crownColor: '#ffd700',
        label: vipBadge && !vipBadge.includes('زائر') ? vipBadge : 'ذهبي VIP ⭐',
        shortIcon: '⭐',
        badgeClass: 'bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-600 text-slate-950 border-amber-200/90 shadow-2xs',
        nameColorClass: 'featured-name-shimmer featured-shimmer-gold font-black text-amber-700',
        nameColorDarkClass: 'featured-name-shimmer featured-shimmer-gold font-black text-yellow-300',
        nameFontClass: 'font-rank-amiri',
        namePillClass: 'bg-amber-100/80 border border-amber-300/75 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-amber-500/15 border border-amber-400/45 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: RANK_FRAME_THEMES.vip_gold.gradient,
        frameAnimationClass: 'vip-frame-spin',
        ringGlowClass: 'vip-gold-glow',
        joinBannerClass: 'bg-gradient-to-r from-[#451a03]/95 via-[#92400e]/95 to-[#b45309]/95 border-amber-300/85 text-amber-50 shadow-[0_5px_16px_rgba(255,215,0,0.32)]',
        joinDotColor: '#ffd700',
        profileHeaderClass: 'from-amber-700 via-yellow-600 to-amber-500 text-white border-amber-200/40',
      };
    case 'vip_silver':
      return {
        tierKey: 'vip_silver',
        isPrivileged: true,
        isLeadership: false,
        crownColor: '#c0c0c0',
        label: vipBadge && !vipBadge.includes('زائر') ? vipBadge : 'فضي VIP 🥈',
        shortIcon: '🥈',
        badgeClass: 'bg-gradient-to-r from-slate-400 via-slate-100 to-slate-500 text-slate-900 border-white/90 shadow-2xs',
        nameColorClass: 'featured-name-shimmer featured-shimmer-silver font-black text-slate-700',
        nameColorDarkClass: 'featured-name-shimmer featured-shimmer-silver font-black text-slate-200',
        nameFontClass: 'font-rank-tajawal',
        namePillClass: 'bg-slate-200/80 border border-slate-400/75 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-slate-500/20 border border-slate-300/45 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: RANK_FRAME_THEMES.vip_silver.gradient,
        frameAnimationClass: 'vip-frame-spin-slow',
        ringGlowClass: 'vip-silver-glow',
        joinBannerClass: 'bg-gradient-to-r from-slate-800/95 via-slate-600/95 to-slate-700/95 border-slate-300/85 text-slate-50 shadow-[0_5px_14px_rgba(192,192,192,0.3)]',
        joinDotColor: '#e2e8f0',
        profileHeaderClass: 'from-slate-700 via-slate-500 to-slate-400 text-white border-slate-200/40',
      };
    case 'vip_bronze':
      return {
        tierKey: 'vip_bronze',
        isPrivileged: true,
        isLeadership: false,
        crownColor: '#cd7f32',
        label: vipBadge && !vipBadge.includes('زائر') ? vipBadge : 'برونزي VIP 🥉',
        shortIcon: '🥉',
        badgeClass: 'bg-gradient-to-r from-[#8C5A2B] via-[#CD7F32] to-[#FFD194] text-white border-amber-200/80 shadow-2xs',
        nameColorClass: 'featured-name-shimmer featured-shimmer-bronze font-black text-[#8C5A2B]',
        nameColorDarkClass: 'featured-name-shimmer featured-shimmer-bronze font-black text-amber-300',
        nameFontClass: 'font-rank-readex',
        namePillClass: 'bg-orange-100/75 border border-orange-300/70 px-1.5 py-0.5 rounded-md',
        namePillDarkClass: 'bg-orange-500/15 border border-orange-400/40 px-1.5 py-0.5 rounded-md',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: RANK_FRAME_THEMES.vip_bronze.gradient,
        frameAnimationClass: 'vip-frame-spin-slow',
        ringGlowClass: 'vip-bronze-glow',
        joinBannerClass: 'bg-gradient-to-r from-[#431407]/95 via-[#8C5A2B]/95 to-[#CD7F32]/95 border-orange-300/80 text-orange-50 shadow-[0_5px_14px_rgba(205,127,50,0.3)]',
        joinDotColor: '#ffd194',
        profileHeaderClass: 'from-[#6b3e1b] via-[#8C5A2B] to-[#CD7F32] text-white border-amber-300/35',
      };
    case 'guest':
      return {
        tierKey: 'guest',
        isPrivileged: false,
        isLeadership: false,
        crownColor: '',
        label: 'زائر',
        shortIcon: '',
        badgeClass: 'bg-neutral-200 text-neutral-700 border-neutral-300',
        nameColorClass: 'text-slate-600 dark:text-slate-400 font-bold',
        nameColorDarkClass: 'text-slate-400 font-bold',
        nameFontClass: 'font-rank-tajawal',
        namePillClass: '',
        namePillDarkClass: '',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: RANK_FRAME_THEMES.guest.gradient,
        frameAnimationClass: '',
        ringGlowClass: '',
        joinBannerClass: '',
        joinDotColor: '',
        profileHeaderClass: 'from-slate-700 via-slate-600 to-slate-500 text-white border-slate-400/30',
      };
    default:
      // Registered Google account member ('member')
      return {
        tierKey: 'member',
        isPrivileged: false,
        isLeadership: false,
        crownColor: '',
        label: 'عضو (جوجل)',
        shortIcon: '',
        badgeClass: 'bg-gradient-to-r from-[#34A853] to-[#4285F4] text-white border-emerald-200',
        nameColorClass: 'text-emerald-700 dark:text-emerald-300 font-extrabold',
        nameColorDarkClass: 'text-emerald-300 font-extrabold',
        nameFontClass: 'font-rank-cairo',
        namePillClass: '',
        namePillDarkClass: '',
        msgBgClass: '',
        msgBgDarkClass: '',
        msgBorderClass: '',
        frameGradient: RANK_FRAME_THEMES.member.gradient,
        frameAnimationClass: '',
        ringGlowClass: '',
        joinBannerClass: '',
        joinDotColor: '',
        profileHeaderClass: 'from-emerald-700 via-teal-600 to-blue-600 text-white border-emerald-300/35',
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
