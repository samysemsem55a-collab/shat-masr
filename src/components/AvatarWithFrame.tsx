import React, { useId } from 'react';
import { User } from '../types/chat';
import { getRankDisplayMeta, hasPrivilegedRank, RANK_FRAME_THEMES, RankTierKey } from '../utils/userRanks';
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

const PLAIN_SIZE_CLASSES: Record<
  NonNullable<AvatarWithFrameProps['size']>,
  { box: string; text: string; dot: string }
> = {
  xs: { box: 'w-7 h-7', text: 'text-[10px]', dot: 'w-2 h-2 border' },
  sm: { box: 'w-9 h-9', text: 'text-xs', dot: 'w-2.5 h-2.5 border-[1.5px]' },
  md: { box: 'w-11 h-11', text: 'text-sm', dot: 'w-3 h-3 border-2' },
  lg: { box: 'w-14 h-14', text: 'text-lg', dot: 'w-3.5 h-3.5 border-2' },
  xl: { box: 'w-20 h-20', text: 'text-2xl', dot: 'w-4 h-4 border-2' },
};

const FRAMED_SIZE_CLASSES: Record<
  NonNullable<AvatarWithFrameProps['size']>,
  { box: string; innerInset: string; text: string; dot: string }
> = {
  xs: { box: 'w-8 h-8', innerInset: 'inset-[15%]', text: 'text-[9px]', dot: 'w-2 h-2 border' },
  sm: { box: 'w-11 h-11', innerInset: 'inset-[15%]', text: 'text-[10px]', dot: 'w-2.5 h-2.5 border-[1.5px]' },
  md: { box: 'w-13 h-13', innerInset: 'inset-[15%]', text: 'text-xs', dot: 'w-3 h-3 border-2' },
  lg: { box: 'w-20 h-20', innerInset: 'inset-[14%]', text: 'text-base', dot: 'w-3.5 h-3.5 border-2' },
  xl: { box: 'w-28 h-28', innerInset: 'inset-[14%]', text: 'text-xl', dot: 'w-4 h-4 border-2' },
};

const renderCrestBadge = (
  crestKind: 'crown' | 'star' | 'shield' | 'diamond' | 'laurel' | 'moon' | 'flame',
  gradId: string,
  highlight: string,
  gemColor: string
) => {
  switch (crestKind) {
    case 'crown':
      return (
        <g transform="translate(50 9.5)">
          <path
            d="M-12 5 L-14 -4 L-6 1 L0 -7 L6 1 L14 -4 L12 5 Z"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="-7" r="2" fill={gemColor} stroke={highlight} strokeWidth="0.7" />
          <circle cx="-14" cy="-4" r="1.4" fill={highlight} />
          <circle cx="14" cy="-4" r="1.4" fill={highlight} />
          <circle cx="0" cy="2" r="1.7" fill={gemColor} />
        </g>
      );
    case 'star':
      return (
        <g transform="translate(50 9)">
          <path
            d="M0 -7 L2.5 -1.8 L8.5 -1.2 L3.8 2.4 L5.5 7.5 L0 4.5 L-5.5 7.5 L-3.8 2.4 L-8.5 -1.2 L-2.5 -1.8 Z"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="0.5" r="1.6" fill={gemColor} />
        </g>
      );
    case 'shield':
      return (
        <g transform="translate(50 9.5)">
          <path
            d="M-8 -5.5 L0 -7.5 L8 -5.5 L7.5 1.5 C7.2 5 0 7.5 0 7.5 C0 7.5 -7.2 5 -7.5 1.5 Z"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="-0.2" r="1.9" fill={gemColor} />
        </g>
      );
    case 'diamond':
      return (
        <g transform="translate(50 9)">
          <polygon
            points="0,-7 7.5,0 0,7 -7.5,0"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon points="0,-4 4,0 0,4 -4,0" fill={gemColor} opacity="0.85" />
        </g>
      );
    case 'laurel':
      return (
        <g transform="translate(50 9.5)">
          <path
            d="M-10 3.5 C-11 -2 -5 -6 0 -6 C5 -6 11 -2 10 3.5 L6 4.5 L0 1.8 L-6 4.5 Z"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="-1.5" r="2.1" fill={gemColor} stroke={highlight} strokeWidth="0.7" />
        </g>
      );
    case 'moon':
      return (
        <g transform="translate(50 9)">
          <polygon
            points="0,-6.5 6,0 0,6.5 -6,0"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="1.1"
          />
          <circle cx="0" cy="0" r="1.8" fill={gemColor} />
        </g>
      );
    case 'flame':
      return (
        <g transform="translate(50 9.5)">
          <path
            d="M0 -7 C4 -2.5 6.5 0.5 5 4.2 C3.8 6.8 -3.8 6.8 -5 4.2 C-6.5 0.5 -4 -2.5 0 -7 Z"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="1.8" r="1.7" fill={gemColor} />
        </g>
      );
  }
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
  const uid = useId().replace(/:/g, '');
  const effectiveName = name || user?.name || 'عضو';
  const effectiveAvatar = avatar ?? user?.avatar;
  const effectiveRole = role ?? user?.role;
  const isPrivileged = hasPrivilegedRank(effectiveRole);
  const rankMeta = getRankDisplayMeta(effectiveRole, user?.vipBadge);
  const tierKey = rankMeta.tierKey;
  const frameTheme =
    isPrivileged && tierKey !== 'member'
      ? RANK_FRAME_THEMES[tierKey as Exclude<RankTierKey, 'member'>]
      : null;

  const plainDims = PLAIN_SIZE_CLASSES[size];
  const framedDims = FRAMED_SIZE_CLASSES[size];

  const renderInnerImage = (textClass: string) => (
    <div
      className={`w-full h-full rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-black text-slate-700 dark:text-slate-200 ${textClass}`}
    >
      {effectiveAvatar ? (
        <img
          src={effectiveAvatar}
          alt={effectiveName}
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        <span>{effectiveName.charAt(0)}</span>
      )}
    </div>
  );

  if (frameTheme) {
    const gradId = `shatFrameGrad_${uid}`;
    const accentGradId = `shatFrameAccent_${uid}`;
    return (
      <div
        onClick={onClick}
        title={title}
        className={`relative inline-flex items-center justify-center shrink-0 select-none ${framedDims.box} ${onClick ? 'cursor-pointer' : ''} ${className}`}
      >
        {/* Subtle aura glow strictly behind privileged frames */}
        <span
          aria-hidden="true"
          className="fresh-frame-aura absolute inset-[10%] rounded-full pointer-events-none"
          style={{
            boxShadow: `0 0 14px ${frameTheme.auraRgba}, 0 0 4px ${frameTheme.auraRgba}`,
          }}
        />

        {/* Circular avatar cleanly centered inside frame inner aperture (zero face clipping) */}
        <div
          className={`absolute ${framedDims.innerInset} rounded-full overflow-hidden bg-white dark:bg-slate-900 ring-1 ring-white/80 z-[1]`}
        >
          {renderInnerImage(framedDims.text)}
        </div>

        {/* Bespoke Crisp Geometric Vector Frame per Rank Tier */}
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none select-none z-[2] overflow-visible"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={frameTheme.highlight} />
              <stop offset="35%" stopColor={frameTheme.secondary} />
              <stop offset="72%" stopColor={frameTheme.primary} />
              <stop offset="100%" stopColor={frameTheme.highlight} />
            </linearGradient>
            <linearGradient id={accentGradId} x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={frameTheme.secondary} />
              <stop offset="50%" stopColor={frameTheme.highlight} />
              <stop offset="100%" stopColor={frameTheme.primary} />
            </linearGradient>
          </defs>

          {/* Outer faceted ornamental arc notches */}
          <circle
            cx="50"
            cy="52"
            r="41.5"
            fill="none"
            stroke={`url(#${accentGradId})`}
            strokeWidth="2.2"
            strokeDasharray="10 5"
            opacity="0.9"
          />

          {/* Primary metallic bevel bezel */}
          <circle
            cx="50"
            cy="52"
            r="38"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="5.2"
          />

          {/* Crisp specular inner rim */}
          <circle
            cx="50"
            cy="52"
            r="35.3"
            fill="none"
            stroke={frameTheme.highlight}
            strokeWidth="1"
            opacity="0.88"
          />

          {/* Cardinal jewel accents on sides & bottom */}
          <circle cx="11.5" cy="52" r="2.4" fill={frameTheme.gemColor} stroke={frameTheme.highlight} strokeWidth="0.8" />
          <circle cx="88.5" cy="52" r="2.4" fill={frameTheme.gemColor} stroke={frameTheme.highlight} strokeWidth="0.8" />
          <circle cx="50" cy="90.5" r="2.4" fill={frameTheme.gemColor} stroke={frameTheme.highlight} strokeWidth="0.8" />

          {/* Side filigree wings for leadership & gold/diamond */}
          {(tierKey === 'owner' || tierKey === 'super_admin' || tierKey === 'admin' || tierKey === 'vip_diamond' || tierKey === 'vip_gold') && (
            <g fill="none" stroke={`url(#${gradId})`} strokeWidth="1.6" strokeLinecap="round">
              <path d="M9 44 C5.5 48 5.5 56 9 60" />
              <path d="M91 44 C94.5 48 94.5 56 91 60" />
            </g>
          )}

          {/* Top Rank Crest */}
          {renderCrestBadge(frameTheme.crestKind, gradId, frameTheme.highlight, frameTheme.gemColor)}
        </svg>

        {showOnlineDot && isUserTrulyOnline(user) && (
          <span
            className={`absolute bottom-0.5 right-0.5 rounded-full border-white dark:border-slate-900 shadow-xs z-[4] ${framedDims.dot} ${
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
  }

  /* Completely plain avatar for regular visitors / عضو عادي (zero frame, crown, glow, shine, or fire) */
  return (
    <div
      onClick={onClick}
      title={title}
      className={`relative inline-flex items-center justify-center shrink-0 ${plainDims.box} ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      <div className="w-full h-full rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
        {renderInnerImage(plainDims.text)}
      </div>

      {showOnlineDot && isUserTrulyOnline(user) && (
        <span
          className={`absolute bottom-0 right-0 rounded-full border-white dark:border-slate-900 shadow-xs z-10 ${plainDims.dot} ${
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
