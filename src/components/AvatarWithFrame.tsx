import React from 'react';
import { User } from '../types/chat';
import { getRankDisplayMeta, hasPrivilegedRank } from '../utils/userRanks';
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

const SIZE_CLASSES: Record<
  NonNullable<AvatarWithFrameProps['size']>,
  { outer: string; padding: string; text: string; dot: string; crownBox: string; crownPos: string }
> = {
  xs: { outer: 'w-7 h-7', padding: 'p-[2px]', text: 'text-[10px]', dot: 'w-2 h-2 border', crownBox: 'w-3.5 h-2.5', crownPos: '-top-2' },
  sm: { outer: 'w-9 h-9', padding: 'p-[2px]', text: 'text-xs', dot: 'w-2.5 h-2.5 border-[1.5px]', crownBox: 'w-4 h-3', crownPos: '-top-2.5' },
  md: { outer: 'w-11 h-11', padding: 'p-[2.5px]', text: 'text-sm', dot: 'w-3 h-3 border-2', crownBox: 'w-[18px] h-3.5', crownPos: '-top-2.5' },
  lg: { outer: 'w-16 h-16', padding: 'p-[3px]', text: 'text-lg', dot: 'w-3.5 h-3.5 border-2', crownBox: 'w-6 h-4', crownPos: '-top-3' },
  xl: { outer: 'w-24 h-24', padding: 'p-[3.5px]', text: 'text-2xl', dot: 'w-4 h-4 border-2', crownBox: 'w-7 h-5', crownPos: '-top-3.5' },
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
  const effectiveRole = role ?? user?.role;
  const isPrivileged = hasPrivilegedRank(effectiveRole);
  const rankMeta = getRankDisplayMeta(effectiveRole, user?.vipBadge);
  const dims = SIZE_CLASSES[size];

  const renderInnerImage = () => (
    <div className={`w-full h-full rounded-full overflow-hidden bg-slate-100 flex items-center justify-center font-black text-slate-700 ${dims.text}`}>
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

  return (
    <div
      onClick={onClick}
      title={title}
      className={`relative inline-flex items-center justify-center shrink-0 ${dims.outer} ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {isPrivileged ? (
        <>
          {/* Lightweight glowing fire aura strictly for Owner / Super Admin / Admin */}
          {rankMeta.isLeadership && (
            <span
              aria-hidden="true"
              className="absolute -inset-[3px] rounded-full vip-leadership-fire-ring"
            />
          )}
          {/* Rotating GPU-accelerated conic gradient ring strictly for VIP/Admin/Owner */}
          <span
            aria-hidden="true"
            style={{ background: rankMeta.frameGradient }}
            className={`absolute inset-0 rounded-full ${rankMeta.frameAnimationClass} ${rankMeta.ringGlowClass}`}
          />
          <div className={`relative w-full h-full rounded-full ${dims.padding}`}>
            <div className="w-full h-full rounded-full bg-white p-[1px]">
              {renderInnerImage()}
            </div>
          </div>
          {rankMeta.crownColor && (
            <span
              className={`absolute ${dims.crownPos} left-1/2 -translate-x-1/2 z-10 select-none pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]`}
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 18" className={dims.crownBox} fill="none">
                <path
                  d="M2 14L4 5L9 9.5L12 3L15 9.5L20 5L22 14H2Z"
                  fill={rankMeta.crownColor}
                  stroke="#ffffff"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
                <rect x="3" y="14.5" width="18" height="2.4" rx="1.2" fill={rankMeta.crownColor} stroke="#ffffff" strokeWidth="0.9" />
              </svg>
            </span>
          )}
        </>
      ) : (
        /* Clean plain circular avatar for regular members and guests */
        <div className="w-full h-full rounded-full border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
          {renderInnerImage()}
        </div>
      )}

      {showOnlineDot && isUserTrulyOnline(user) && (
        <span
          className={`absolute bottom-0 right-0 rounded-full border-white shadow-xs z-10 ${dims.dot} ${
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
