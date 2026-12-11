import React, { useEffect, useMemo, useState } from 'react';
import { X, Users, Search, Sparkles } from 'lucide-react';
import { User } from '../types/chat';
import { AvatarWithFrame } from './AvatarWithFrame';
import { getRankDisplayMeta, hasPrivilegedRank } from '../utils/userRanks';
import { formatLastSeenArabic, isUserTrulyOnline } from '../utils/presenceStatus';
import { VerifiedBadge } from '../utils/verifiedBadge';

const RANK_SORT_ORDER: Record<string, number> = {
  owner: 0,
  admin: 1,
  vip_diamond: 2,
  vip_gold: 3,
  vip_silver: 4,
  vip_bronze: 5,
  member: 6,
  guest: 7,
};

interface AllMembersModalProps {
  isOpen: boolean;
  onClose: () => void;
  allUsers: User[];
  onlineUsers: User[];
  registeredUsersCount?: number;
  hasLoadedUsers?: boolean;
  currentUser: User;
  onSelectUser: (user: User) => void;
}

export const AllMembersModal: React.FC<AllMembersModalProps> = ({
  isOpen,
  onClose,
  allUsers,
  onlineUsers,
  registeredUsersCount,
  hasLoadedUsers = false,
  currentUser,
  onSelectUser,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingTimedOut, setLoadingTimedOut] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setLoadingTimedOut(false);
      return;
    }
    if (hasLoadedUsers) {
      setLoadingTimedOut(true);
      return;
    }
    const timer = setTimeout(() => setLoadingTimedOut(true), 3000);
    return () => clearTimeout(timer);
  }, [isOpen, hasLoadedUsers]);

  const mergedMembers = useMemo(() => {
    const onlineById = new Map<string, User>();
    onlineUsers.forEach((u) => {
      if (u?.id) onlineById.set(u.id, u);
    });

    const combinedMap = new Map<string, User>();
    allUsers.forEach((u) => {
      if (!u?.id) return;
      const live = onlineById.get(u.id);
      const isOnline =
        u.id === currentUser.id
          ? currentUser.status !== 'offline'
          : Boolean(live && isUserTrulyOnline(live)) || isUserTrulyOnline(u);
      combinedMap.set(u.id, {
        ...u,
        ...(live || {}),
        isOnline,
        status: isOnline ? (live?.status || u.status || 'online') : 'offline',
        lastSeen: live?.lastSeen ?? u.lastSeen,
      });
    });

    // Include current user cleanly only if they hold an upgraded membership/staff rank
    if (
      currentUser?.id &&
      !combinedMap.has(currentUser.id) &&
      !currentUser.isGuest &&
      (hasPrivilegedRank(currentUser.role) ||
        (currentUser.email || '').toLowerCase().trim() === 'samielsayed555@gmail.com')
    ) {
      combinedMap.set(currentUser.id, {
        ...currentUser,
        isOnline: true,
        status: currentUser.status || 'online',
      });
    }

    return Array.from(combinedMap.values()).sort((a, b) => {
      const tierA =
        (a.email || '').toLowerCase().trim() === 'samielsayed555@gmail.com'
          ? 'owner'
          : getRankDisplayMeta(a.role, a.vipBadge).tierKey;
      const tierB =
        (b.email || '').toLowerCase().trim() === 'samielsayed555@gmail.com'
          ? 'owner'
          : getRankDisplayMeta(b.role, b.vipBadge).tierKey;
      const rankA = RANK_SORT_ORDER[tierA] ?? 6;
      const rankB = RANK_SORT_ORDER[tierB] ?? 6;
      if (rankA !== rankB) return rankA - rankB;
      const aOnline = a.isOnline ? 1 : 0;
      const bOnline = b.isOnline ? 1 : 0;
      if (bOnline !== aOnline) return bOnline - aOnline;
      if (!aOnline && !bOnline) {
        const diff = (Number(b.lastSeen) || 0) - (Number(a.lastSeen) || 0);
        if (diff !== 0) return diff;
      }
      return (a.name || '').localeCompare(b.name || '', 'ar');
    });
  }, [allUsers, onlineUsers, currentUser]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return mergedMembers;
    return mergedMembers.filter(
      (u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q)
    );
  }, [mergedMembers, searchQuery]);

  if (!isOpen) return null;

  const authoritativeTotal =
    allUsers.length > 0 ? allUsers.length : Math.max(0, registeredUsersCount || 0);
  const onlineCount = mergedMembers.filter((m) => m.isOnline).length;

  return (
    <div
      onClick={onClose}
      dir="rtl"
      className="fixed inset-0 z-[210] bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="كل الأعضاء المسجلين"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
      >
        {/* Header */}
        <div className="p-4 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] text-[#2A1747] dark:text-amber-50 border-b border-purple-200/80 dark:border-amber-400/25 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/80 dark:bg-white/15 border border-purple-200/80 dark:border-white/25 text-purple-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black flex items-center gap-1.5 truncate">
                <span>كل الأعضاء</span>
                <span className="px-2 py-0.5 rounded-full bg-purple-600/15 dark:bg-amber-400/20 text-[#2A1747] dark:text-amber-100 text-[11px] font-black tabular-nums">
                  {authoritativeTotal.toLocaleString()}
                </span>
              </h3>
              <p className="text-[11px] text-purple-800/80 dark:text-amber-200/80 truncate">
                متصل الآن: {onlineCount.toLocaleString()} • جميع الأعضاء المسجلين
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-full bg-white/80 hover:bg-white dark:bg-white/15 dark:hover:bg-white/25 text-[#2A1747] dark:text-amber-50 border border-purple-200/80 dark:border-white/20 cursor-pointer transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Input */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن عضو بالاسم..."
              className="w-full pr-9 pl-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        </div>

        {/* Stacked Vertical List of All Registered Members */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-2">
          {filteredMembers.length === 0 ? (
            <div className="py-10 text-center space-y-2 text-slate-500 dark:text-slate-400">
              <Sparkles className="w-7 h-7 mx-auto text-amber-500/80" />
              <p className="text-xs font-bold">
                {searchQuery.trim()
                  ? 'لا يوجد عضو مطابق للبحث'
                  : hasLoadedUsers || loadingTimedOut
                  ? 'لا يوجد أعضاء مرقيين مسجلين حالياً'
                  : 'جاري تحميل قائمة الأعضاء المسجلين من قاعدة البيانات...'}
              </p>
            </div>
          ) : (
            filteredMembers.map((member) => {
              const isPrivileged = hasPrivilegedRank(member.role);
              const rankMeta = getRankDisplayMeta(member.role, member.vipBadge);
              const isMe = member.id === currentUser.id;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectUser(member);
                  }}
                  className="w-full p-2.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/75 hover:bg-amber-50/70 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:border-amber-300 dark:hover:border-amber-600/60 flex items-center justify-between gap-2.5 text-right transition cursor-pointer active:scale-[0.99]"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <AvatarWithFrame user={member} size="sm" showOnlineDot={Boolean(member.isOnline)} />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-xs sm:text-[13px] font-black truncate max-w-[165px] ${rankMeta.nameFontClass} ${rankMeta.nameColorClass}`}
                        >
                          {member.name || 'عضو شات مصر'}
                        </span>
                        <VerifiedBadge verified={member.verified} role={member.role} size="xs" />
                        <span className="text-xs">{member.countryFlag || '🇪🇬'}</span>
                        {isMe && (
                          <span className="px-1.5 py-0.2 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200 text-[9.5px] font-black">
                            أنت
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {isPrivileged && (
                          <span className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-black border ${rankMeta.badgeClass}`}>
                            {rankMeta.label}
                          </span>
                        )}
                        {member.isOnline ? (
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            <span>متصل الآن</span>
                          </span>
                        ) : (
                          <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                            {formatLastSeenArabic(member.lastSeen)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-black text-slate-700 dark:text-slate-200 shrink-0">
                    الملف ←
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
