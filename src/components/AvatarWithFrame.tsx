import React from 'react';
import { User } from '../types/chat';
import { getRankDisplayMeta, RANK_FRAME_THEMES } from '../utils/userRanks';
import { isUserTrulyOnline } from '../utils/presenceStatus';

interface AvatarWithFrameProps {
  user?: Partial<User> | null;
  name?: string;
  avatar?: string;
  role?: User['role'] | string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showOnlineDot?: boolean;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  className?: string;
  title?: string;
}

const SIZE_METRICS: Record<
  NonNullable<AvatarWithFrameProps['size']>,
  { box: string; ringPad: string; text: string; dot: string; crest: string }
> = {
  xs: {
    box: 'w-8 h-8',
    ringPad: 'p-[2px]',
    text: 'text-[10px]',
    dot: 'w-2 h-2 border',
    crest: '-top-1.5 text-[9px] w-4 h-4',
  },
  sm: {
    box: 'w-10 h-10',
    ringPad: 'p-[2.5px]',
    text: 'text-xs',
    dot: 'w-2.5 h-2.5 border-[1.5px]',
    crest: '-top-1.5 text-[10px] w-4 h-4',
  },
  md: {
    box: 'w-12 h-12',
    ringPad: 'p-[3px]',
    text: 'text-sm',
    dot: 'w-3 h-3 border-2',
    crest: '-top-2 text-[11px] w-5 h-5',
  },
  lg: {
    box: 'w-16 h-16 sm:w-[70px] sm:h-[70px]',
    ringPad: 'p-[3.5px]',
    text: 'text-lg',
    dot: 'w-3.5 h-3.5 border-2',
    crest: '-top-2 text-xs w-6 h-6',
  },
  xl: {
    box: 'w-24 h-24',
    ringPad: 'p-[4px]',
    text: 'text-2xl',
    dot: 'w-4 h-4 border-2',
    crest: '-top-2.5 text-sm w-7 h-7',
  },
};

export const AvatarWithFrame: React.FC<AvatarWithFrameProps> = ({
  user,
  name,
  avatar,
  role,
  size = 'sm',
  showOnlineDot = false,
  onClick,
  className = '',
  title,
}) => {
  const effectiveName = name || user?.name || 'عضو';
  const effectiveAvatar = avatar ?? user?.avatar;
  const effectiveRole = role ?? user?.role ?? 'guest';
  const rankMeta = getRankDisplayMeta(effectiveRole, user?.vipBadge);
  const frameTheme = RANK_FRAME_THEMES[rankMeta.tierKey] || RANK_FRAME_THEMES.guest;
  const isPrivilegedFrame = Boolean(rankMeta.isPrivileged && frameTheme.animatedShimmer);
  const metrics = SIZE_METRICS[size];
  const onlineNow = showOnlineDot && isUserTrulyOnline(user);

  return (
    <div
      onClick={onClick}
      title={title}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${metrics.box} ${
        onClick ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {isPrivilegedFrame ? (
        <div
          className={`relative w-full h-full rounded-full ${metrics.ringPad} transition-transform duration-200 ${rankMeta.ringGlowClass}`}
          style={{
            boxShadow: `0 0 12px ${frameTheme.glowRgba}`,
            borderRadius: '50%',
          }}
        >
          {/* Rotating GPU-composited metallic ring */}
          <div
            aria-hidden="true"
            className={`absolute inset-0 rounded-full ${rankMeta.frameAnimationClass}`}
            style={{
              background: frameTheme.gradient,
              borderRadius: '50%',
            }}
          />
          {/* Gloss metallic sweep */}
          <span aria-hidden="true" className="vip-frame-shine-sweep z-[2]" />

          {/* Crisp Inner Bezel + Avatar Image */}
          <div
            className="relative z-[1] w-full h-full rounded-full overflow-hidden bg-white dark:bg-slate-900 flex items-center justify-center font-black text-slate-700 dark:text-slate-200"
            style={{
              boxShadow: `inset 0 0 0 1.5px ${frameTheme.innerRing}`,
              borderRadius: '50%',
            }}
          >
            {effectiveAvatar ? (
              <img
                src={effectiveAvatar}
                alt={effectiveName}
                className={`w-full h-full object-cover rounded-full ${metrics.text}`}
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className={metrics.text}>{effectiveName.charAt(0)}</span>
            )}
          </div>
        </div>
      ) : (
        {/* Refined member / guest bezel: understated, but visually distinct. */}
        <div
          className={`relative w-full h-full rounded-full p-[2px] ${rankMeta.tierKey === 'member'
            ? 'bg-gradient-to-br from-emerald-300 via-teal-500 to-emerald-700 shadow-[0_0_7px_rgba(16,185,129,0.22)]'
            : 'bg-gradient-to-br from-slate-200 via-slate-400 to-slate-600 dark:from-slate-500 dark:via-slate-600 dark:to-slate-800'}`}
        >
          <div className="w-full h-full rounded-full overflow-hidden bg-white dark:bg-slate-900 flex items-center justify-center font-bold text-slate-700 dark:text-slate-200"
            style={{ boxShadow: `inset 0 0 0 1px ${rankMeta.tierKey === 'member' ? '#a7f3d0' : '#cbd5e1'}` }}>
            {effectiveAvatar ? (
              <img
                src={effectiveAvatar}
                alt={effectiveName}
                className={`w-full h-full object-cover rounded-full ${metrics.text}`}
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className={metrics.text}>{effectiveName.charAt(0)}</span>
            )}
          </div>
        </div>
      )}

      {/* Top Centered Circular Rank Crest Badge */}
      {isPrivilegedFrame && frameTheme.badgeIcon && (
        <span
          aria-hidden="true"
          className={`absolute left-1/2 -translate-x-1/2 ${metrics.crest} rounded-full border shadow-sm flex items-center justify-center leading-none z-[3] pointer-events-none ${frameTheme.badgeBgClass}`}
        >
          {frameTheme.badgeIcon}
        </span>
      )}

      {/* Online / Busy / DND Dot */}
      {onlineNow && (
        <span
          className={`absolute bottom-0 right-0 rounded-full border-white dark:border-slate-900 shadow-xs z-[4] ${metrics.dot} ${
            user?.status === 'busy'
              ? 'bg-amber-500'
              : user?.status === 'dnd'
              ? 'bg-rose-500'
              : 'bg-emerald-500'
          }`}
        />
      )}
    </div>
  );
};
