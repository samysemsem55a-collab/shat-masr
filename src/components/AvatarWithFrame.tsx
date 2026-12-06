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
  xs: { box: 'w-8 h-8', innerInset: 'inset-[11%]', text: 'text-[9px]', dot: 'w-2 h-2 border' },
  sm: { box: 'w-11 h-11', innerInset: 'inset-[11%]', text: 'text-[10px]', dot: 'w-2.5 h-2.5 border-[1.5px]' },
  md: { box: 'w-13 h-13', innerInset: 'inset-[11%]', text: 'text-xs', dot: 'w-3 h-3 border-2' },
  lg: { box: 'w-20 h-20', innerInset: 'inset-[10.5%]', text: 'text-base', dot: 'w-3.5 h-3.5 border-2' },
  xl: { box: 'w-28 h-28', innerInset: 'inset-[10.5%]', text: 'text-xl', dot: 'w-4 h-4 border-2' },
};

const renderCrestBadge = (
  crestKind: 'crown' | 'star' | 'shield' | 'diamond' | 'laurel' | 'moon' | 'flame',
  gradId: string,
  highlight: string,
  gemColor: string,
  deepShade: string
) => {
  switch (crestKind) {
    case 'crown':
      return (
        <g transform="translate(50 9)">
          <path
            d="M-13 5.5 L-15.5 -4.5 L-7 0.5 L0 -8.5 L7 0.5 L15.5 -4.5 L13 5.5 Z"
            fill={`url(#${gradId})`}
            stroke={deepShade}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M-12.5 5 L-14.8 -4 L-6.8 0.8 L0 -8 L6.8 0.8 L14.8 -4 L12.5 5 Z"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <polygon points="0,-10.2 2.4,-7.5 0,-4.8 -2.4,-7.5" fill={gemColor} stroke={highlight} strokeWidth="0.7" />
          <circle cx="-15" cy="-4.5" r="1.6" fill={highlight} />
          <circle cx="15" cy="-4.5" r="1.6" fill={highlight} />
          <circle cx="-7" cy="1.6" r="1.3" fill={gemColor} />
          <circle cx="7" cy="1.6" r="1.3" fill={gemColor} />
          <circle cx="0" cy="2" r="2" fill={gemColor} stroke={highlight} strokeWidth="0.6" />
        </g>
      );
    case 'star':
      return (
        <g transform="translate(50 9)">
          <path
            d="M0 -8.5 L2.8 -2.2 L9.5 -1.4 L4.4 2.8 L6.2 8.5 L0 5 L-6.2 8.5 L-4.4 2.8 L-9.5 -1.4 L-2.8 -2.2 Z"
            fill={`url(#${gradId})`}
            stroke={deepShade}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M0 -8 L2.6 -2 L9 -1.3 L4.2 2.6 L5.8 8 L0 4.7 L-5.8 8 L-4.2 2.6 L-9 -1.3 L-2.6 -2 Z"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="0.6" r="2" fill={gemColor} stroke={highlight} strokeWidth="0.6" />
        </g>
      );
    case 'shield':
      return (
        <g transform="translate(50 9.5)">
          <path
            d="M-9 -6 L0 -8.5 L9 -6 L8.4 1.8 C8 5.6 0 8.5 0 8.5 C0 8.5 -8 5.6 -8.4 1.8 Z"
            fill={`url(#${gradId})`}
            stroke={deepShade}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M-8.5 -5.6 L0 -8 L8.5 -5.6 L8 1.7 C7.6 5.3 0 8 0 8 C0 8 -7.6 5.3 -8 1.7 Z"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
          <polygon points="0,-3.5 2.7,0 0,3.5 -2.7,0" fill={gemColor} stroke={highlight} strokeWidth="0.6" />
        </g>
      );
    case 'diamond':
      return (
        <g transform="translate(50 9)">
          <polygon
            points="0,-8.5 8.8,0 0,8.5 -8.8,0"
            fill={`url(#${gradId})`}
            stroke={deepShade}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <polygon
            points="0,-8 8.2,0 0,8 -8.2,0"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
          <polygon points="0,-4.4 4.4,0 0,4.4 -4.4,0" fill={gemColor} stroke={highlight} strokeWidth="0.6" />
        </g>
      );
    case 'laurel':
      return (
        <g transform="translate(50 9.5)">
          <path
            d="M-11.5 3.8 C-12.5 -2.2 -5.5 -6.8 0 -6.8 C5.5 -6.8 12.5 -2.2 11.5 3.8 L6.5 5 L0 2 L-6.5 5 Z"
            fill={`url(#${gradId})`}
            stroke={deepShade}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M-11 3.5 C-11.8 -2 -5.2 -6.3 0 -6.3 C5.2 -6.3 11.8 -2 11 3.5 L6.2 4.6 L0 1.8 L-6.2 4.6 Z"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
          <polygon points="0,-4.5 2.6,-1.6 0,1.3 -2.6,-1.6" fill={gemColor} stroke={highlight} strokeWidth="0.65" />
        </g>
      );
    case 'moon':
      return (
        <g transform="translate(50 9)">
          <polygon
            points="0,-7.5 7.2,0 0,7.5 -7.2,0"
            fill={`url(#${gradId})`}
            stroke={deepShade}
            strokeWidth="1.4"
          />
          <polygon
            points="0,-7 6.6,0 0,7 -6.6,0"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="0.9"
          />
          <circle cx="0" cy="0" r="2.2" fill={gemColor} stroke={highlight} strokeWidth="0.6" />
        </g>
      );
    case 'flame':
      return (
        <g transform="translate(50 9.5)">
          <path
            d="M0 -8 C4.5 -2.8 7.5 0.5 5.8 4.8 C4.2 7.5 -4.2 7.5 -5.8 4.8 C-7.5 0.5 -4.5 -2.8 0 -8 Z"
            fill={`url(#${gradId})`}
            stroke={deepShade}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M0 -7.5 C4.2 -2.6 7 0.5 5.4 4.5 C3.9 7 -3.9 7 -5.4 4.5 C-7 0.5 -4.2 -2.6 0 -7.5 Z"
            fill={`url(#${gradId})`}
            stroke={highlight}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="2" r="2" fill={gemColor} stroke={highlight} strokeWidth="0.6" />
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
    const bevelGradId = `shatFrameBevel_${uid}`;
    const isRoyalTier =
      tierKey === 'owner' ||
      tierKey === 'super_admin' ||
      tierKey === 'admin' ||
      tierKey === 'vip_diamond' ||
      tierKey === 'vip_gold';
    return (
      <div
        onClick={onClick}
        title={title}
        className={`relative inline-flex items-center justify-center shrink-0 select-none ${framedDims.box} ${onClick ? 'cursor-pointer' : ''} ${className}`}
      >
        {/* Subtle luminous aura & soft rotating conic sheen strictly behind privileged frames */}
        <span
          aria-hidden="true"
          className="fresh-frame-aura absolute inset-[8%] rounded-full pointer-events-none"
          style={{
            boxShadow: `0 0 16px ${frameTheme.auraRgba}, 0 0 5px ${frameTheme.auraRgba}`,
          }}
        />
        <span
          aria-hidden="true"
          className="rank-frame-halo absolute inset-[9%] rounded-full pointer-events-none opacity-65"
          style={{
            background: rankMeta.frameGradient,
            WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))',
            mask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))',
          }}
        />

        {/* Circular avatar cleanly centered inside frame inner aperture (zero face clipping) */}
        <div
          className={`absolute ${framedDims.innerInset} rounded-full overflow-hidden bg-white dark:bg-slate-900 ring-1 ring-white/85 z-[1]`}
        >
          {renderInnerImage(framedDims.text)}
        </div>

        {/* Bespoke Jewel-Grade Geometric Vector Frame per Rank Tier */}
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none select-none z-[2] overflow-visible"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={frameTheme.highlight} />
              <stop offset="28%" stopColor={frameTheme.secondary} />
              <stop offset="68%" stopColor={frameTheme.primary} />
              <stop offset="100%" stopColor={frameTheme.highlight} />
            </linearGradient>
            <linearGradient id={accentGradId} x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={frameTheme.secondary} />
              <stop offset="50%" stopColor={frameTheme.highlight} />
              <stop offset="100%" stopColor={frameTheme.primary} />
            </linearGradient>
            <linearGradient id={bevelGradId} x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={frameTheme.deepShade} />
              <stop offset="50%" stopColor={frameTheme.primary} />
              <stop offset="100%" stopColor={frameTheme.secondary} />
            </linearGradient>
          </defs>

          {/* Outer faceted ornamental arc notches */}
          <circle
            cx="50"
            cy="52"
            r="43"
            fill="none"
            stroke={`url(#${accentGradId})`}
            strokeWidth="1.9"
            strokeDasharray="9 4 2 4"
            opacity="0.92"
          />

          {/* Sculpted shadow bevel under main rim */}
          <circle
            cx="50"
            cy="52"
            r="39.5"
            fill="none"
            stroke={`url(#${bevelGradId})`}
            strokeWidth="6.4"
            opacity="0.55"
          />

          {/* Primary metallic bevel bezel */}
          <circle
            cx="50"
            cy="52"
            r="38"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="5.4"
          />

          {/* Crisp specular inner & outer bevel hairlines */}
          <circle
            cx="50"
            cy="52"
            r="40.6"
            fill="none"
            stroke={frameTheme.highlight}
            strokeWidth="0.75"
            opacity="0.72"
          />
          <circle
            cx="50"
            cy="52"
            r="35.1"
            fill="none"
            stroke={frameTheme.highlight}
            strokeWidth="1.15"
            opacity="0.92"
          />

          {/* Diagonal diamond spark accents (45° axes) */}
          <polygon points="21,23 23.2,24.2 22,26.4 19.8,25.2" fill={frameTheme.highlight} opacity="0.9" />
          <polygon points="79,23 80.2,25.2 78,26.4 76.8,24.2" fill={frameTheme.highlight} opacity="0.9" />
          <polygon points="21,81 23.2,79.8 22,77.6 19.8,78.8" fill={frameTheme.highlight} opacity="0.9" />
          <polygon points="79,81 80.2,78.8 78,77.6 76.8,79.8" fill={frameTheme.highlight} opacity="0.9" />

          {/* Faceted diamond-cut gemstones on sides & bottom */}
          <polygon
            points="11.5,48.6 14.5,52 11.5,55.4 8.5,52"
            fill={frameTheme.gemColor}
            stroke={frameTheme.highlight}
            strokeWidth="0.9"
          />
          <polygon
            points="88.5,48.6 91.5,52 88.5,55.4 85.5,52"
            fill={frameTheme.gemColor}
            stroke={frameTheme.highlight}
            strokeWidth="0.9"
          />
          <polygon
            points="50,87.4 53.6,90.8 50,94.2 46.4,90.8"
            fill={frameTheme.gemColor}
            stroke={frameTheme.highlight}
            strokeWidth="0.9"
          />

          {/* Royal side filigree wings for leadership & gold/diamond */}
          {isRoyalTier && (
            <g fill="none" stroke={`url(#${gradId})`} strokeWidth="1.8" strokeLinecap="round">
              <path d="M9.5 41.5 C4.2 47 4.2 57 9.5 62.5" />
              <path d="M12.5 44.5 C8.8 48.5 8.8 55.5 12.5 59.5" opacity="0.82" />
              <path d="M90.5 41.5 C95.8 47 95.8 57 90.5 62.5" />
              <path d="M87.5 44.5 C91.2 48.5 91.2 55.5 87.5 59.5" opacity="0.82" />
            </g>
          )}

          {/* Top Rank Crest */}
          {renderCrestBadge(frameTheme.crestKind, gradId, frameTheme.highlight, frameTheme.gemColor, frameTheme.deepShade)}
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
