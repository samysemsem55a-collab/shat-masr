import React from 'react';
import { User } from '../types/chat';
import { getRankDisplayMeta, hasPrivilegedRank, RANK_FRAME_ASSETS } from '../utils/userRanks';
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
  { box: string; scaleClass: string; text: string; dot: string }
> = {
  xs: { box: 'w-9 h-9', scaleClass: 'scale-[1.12]', text: 'text-[9px]', dot: 'w-2 h-2 border' },
  sm: { box: 'w-12 h-12', scaleClass: 'scale-[1.12] -translate-y-[1px]', text: 'text-[10px]', dot: 'w-2.5 h-2.5 border-[1.5px]' },
  md: { box: 'w-14 h-14', scaleClass: 'scale-[1.12] -translate-y-[1px]', text: 'text-xs', dot: 'w-3 h-3 border-2' },
  lg: { box: 'w-20 h-20', scaleClass: 'scale-[1.06]', text: 'text-base', dot: 'w-3.5 h-3.5 border-2' },
  xl: { box: 'w-28 h-28', scaleClass: 'scale-[1.04]', text: 'text-xl', dot: 'w-4 h-4 border-2' },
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
  const frameAsset =
    isPrivileged && rankMeta.tierKey !== 'member'
      ? RANK_FRAME_ASSETS[rankMeta.tierKey]
      : null;

  const plainDims = PLAIN_SIZE_CLASSES[size];
  const framedDims = FRAMED_SIZE_CLASSES[size];

  const renderInnerImage = (textClass: string) => (
    <div className={`w-full h-full rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-black text-slate-700 dark:text-slate-200 ${textClass}`}>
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

  if (frameAsset) {
    return (
      <div
        onClick={onClick}
        title={title}
        className={`relative inline-flex items-center justify-center shrink-0 select-none ${framedDims.box} ${onClick ? 'cursor-pointer' : ''} ${className}`}
      >
        <div className={`relative w-full h-full ${framedDims.scaleClass}`}>
          {/* Circular user avatar mathematically centered inside the transparent inner ring */}
          <div
            style={{
              width: `${frameAsset.diameterPct + 1.5}%`,
              height: `${frameAsset.diameterPct + 1.5}%`,
              left: `${frameAsset.cxPct}%`,
              top: `${frameAsset.cyPct}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className="absolute rounded-full overflow-hidden z-[1]"
          >
            {renderInnerImage(framedDims.text)}
          </div>

          {/* Exact pixel-extracted transparent rank frame overlay */}
          <img
            src={frameAsset.src}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none z-[2]"
          />

          {/* GPU-composited gentle shine sweep strictly for framed rank avatars */}
          <span aria-hidden="true" className="vip-frame-shine-sweep z-[3]" />
        </div>

        {showOnlineDot && isUserTrulyOnline(user) && (
          <span
            className={`absolute bottom-0.5 right-0.5 rounded-full border-white dark:border-slate-900 shadow-xs z-[3] ${framedDims.dot} ${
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
