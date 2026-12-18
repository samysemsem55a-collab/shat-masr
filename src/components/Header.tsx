import React, { useState, useRef, useEffect } from 'react';
import { 
  Bell, 
  Share2, 
  Users, 
  Crown, 
  Radio,
  MessageCircle,
  UserPlus,
  ShieldCheck,
  LogOut,
  MoreVertical,
  SlidersHorizontal,
  Trophy,
  Moon,
  Sun,
  LifeBuoy
} from 'lucide-react';
import { User, UnreadSenderSummary } from '../types/chat';
import { isUserAdminOrOwner } from '../data/seedData';
import { getRankDisplayMeta, hasPrivilegedRank } from '../utils/userRanks';
import { AvatarWithFrame } from './AvatarWithFrame';
import { toast } from '../utils/appToast';
import { VerifiedBadge } from '../utils/verifiedBadge';
import { realtimeSocket } from '../services/realtimeSocket';
import appBrandIcon from '../assets/images/shat_masr_official_icon.png';

interface HeaderProps {
  currentUser: User;
  onOpenWallet: () => void;
  onOpenVip: () => void;
  onOpenProfile: () => void;
  onOpenNotifications: () => void;
  onOpenOnlineUsers: () => void;
  onOpenFriendRequests: () => void;
  onOpenLeaderboard?: () => void;
  onOpenAdmin?: () => void;
  pendingFriendRequestsCount: number;
  onlineUsersCount: number;
  onOpenRadio: () => void;
  isRadioPlaying: boolean;
  onAvatarChanged?: (newAvatarUrl: string) => void;
  onLogout?: () => void;
  unreadMessagesBySender?: UnreadSenderSummary[];
  totalUnreadMessagesCount?: number;
  onOpenSenderChat?: (sender: { senderId: string; senderName: string; senderAvatar: string }) => void;
  onClearAllUnreadMessages?: () => void;
  onOpenMessagesTab?: () => void;
  isDarkMode?: boolean;
  onToggleDarkMode?: () => void;
  onOpenSupport?: () => void;
  onOpenSettings?: () => void;
  unreadNotificationsCount?: number;
  adminPendingCount?: number;
  activeSection?: 'home' | 'chat' | 'games' | 'profile';
}

export const Header: React.FC<HeaderProps> = React.memo(({
  currentUser,
  onOpenWallet,
  onOpenVip,
  onOpenProfile,
  onOpenNotifications,
  onOpenOnlineUsers,
  onOpenFriendRequests,
  onOpenLeaderboard,
  pendingFriendRequestsCount,
  onlineUsersCount,
  onOpenRadio,
  isRadioPlaying,
  onOpenAdmin,
  onLogout,
  unreadMessagesBySender = [],
  totalUnreadMessagesCount = 0,
  onOpenSenderChat,
  onClearAllUnreadMessages,
  onOpenMessagesTab,
  isDarkMode = false,
  onToggleDarkMode,
  onOpenSupport,
  onOpenSettings,
  unreadNotificationsCount = 0,
  adminPendingCount = 0,
  activeSection = 'home',
}) => {
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [socketState, setSocketState] = useState<'connected' | 'reconnecting' | 'disconnected'>(() =>
    realtimeSocket.getConnectionState()
  );

  // Unified browser network status + live WebSocket connection state
  useEffect(() => {
    const handleOnline = () => setIsBrowserOnline(true);
    const handleOffline = () => setIsBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const unsubSocket = realtimeSocket.subscribeToConnectionState((state) => {
      setSocketState(state);
    });
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubSocket();
    };
  }, []);

  const isEffectiveOnline = isBrowserOnline && currentUser.status !== 'offline';
  const isOwner = isUserAdminOrOwner(currentUser) || currentUser.role === 'owner';
  const rankMeta = getRankDisplayMeta(currentUser.role, currentUser.vipBadge);
  const isPrivileged = hasPrivilegedRank(currentUser.role);

  // Close dropdowns when clicking outside
  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (isMoreMenuOpen && moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isMoreMenuOpen]);

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'شات مصر',
          text: 'انضم الآن إلى شات مصر - أرقى وأجمل شات عربي ومصري مجاني بدون تسجيل!',
          url: window.location.href,
        });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success('تم نسخ رابط شات مصر بنجاح 🔗', {
        description: 'شاركه الآن مع أصدقائك للانضمام إليك'
      });
    } catch {}
  };

  const headerThemeClass =
    activeSection === 'chat'
      ? 'bg-gradient-to-l from-[#DDF0FF] via-[#ECF7FF] to-[#E0F2FE] dark:from-[#0C2544] dark:via-[#102E52] dark:to-[#0E365C] border-sky-200/80 dark:border-sky-400/25'
      : activeSection === 'games'
      ? 'bg-gradient-to-l from-[#E0E7FF] via-[#EEF2FF] to-[#E0F7FA] dark:from-[#171E47] dark:via-[#1E2556] dark:to-[#13334C] border-indigo-200/80 dark:border-cyan-400/25'
      : activeSection === 'profile'
      ? 'bg-gradient-to-l from-[#FFE4E6] via-[#FFF5F5] to-[#FEF3C7] dark:from-[#3B1829] dark:via-[#361D36] dark:to-[#3A2B1D] border-rose-200/80 dark:border-amber-400/25'
      : 'bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] border-purple-200/80 dark:border-amber-400/25';

  return (
    <header dir="rtl" className={`relative shrink-0 z-[50] ${headerThemeClass} backdrop-blur-md border-b px-1.5 sm:px-4 py-1 pt-[calc(env(safe-area-inset-top,0px)+0.25rem)] shadow-sm transition-colors duration-300`}>
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-1 sm:gap-1.5">

        {/* Primary Header Row: Profile + Desktop Brand/Pills + Symmetrical Icon Toolbar */}
        <div className="flex items-center justify-between gap-1 sm:gap-1.5 min-w-0 w-full flex-1">
          
          {/* Right Side (in RTL): Integrated Profile Card + Brand + Desktop Economy Pills */}
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1 md:flex-initial">
            
            {/* Integrated User Profile Card */}
            <div className="flex items-center gap-1.5 p-1 pl-1.5 sm:pl-2.5 rounded-2xl bg-white/95 dark:bg-slate-800/95 hover:bg-white dark:hover:bg-slate-800 border border-white/70 dark:border-slate-700 transition flex-1 md:flex-initial min-w-0 md:max-w-[270px] lg:max-w-[300px] shadow-sm">
              {/* Avatar Wrapper with Status Dot (Camera upload lives exclusively in ProfileView) */}
              <div className="relative shrink-0">
                <AvatarWithFrame
                  user={currentUser}
                  size="sm"
                  showOnlineDot
                  onClick={onOpenProfile}
                  title={`عرض الملف الشخصي: ${currentUser.name}`}
                />
              </div>

              {/* Username right beside avatar, and unified live availability status underneath */}
              <button
                type="button"
                onClick={onOpenProfile}
                title={`عرض الملف الشخصي: ${currentUser.name} (${isEffectiveOnline ? 'متاح' : 'غير متصل'})`}
                className="flex flex-col justify-center leading-tight min-w-0 flex-1 text-right cursor-pointer"
              >
                <div className="flex items-center gap-1 min-w-0">
                  <span className={`text-xs truncate hover:text-indigo-600 transition ${rankMeta.nameColorClass} ${rankMeta.nameFontClass}`}>
                    {currentUser.name}
                  </span>
                  <VerifiedBadge verified={currentUser.verified} role={currentUser.role} size="xs" />
                  {isPrivileged && (
                    <span className={`text-[8.5px] px-1 py-0.5 leading-none rounded border font-black shrink-0 ${rankMeta.badgeClass}`}>
                      {rankMeta.shortIcon}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 text-[9.5px] font-bold mt-0.5 min-w-0">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    !isEffectiveOnline
                      ? 'bg-rose-500'
                      : !isBrowserOnline && socketState === 'reconnecting'
                      ? 'bg-amber-500 animate-pulse'
                      : currentUser.status === 'busy'
                      ? 'bg-amber-500'
                      : currentUser.status === 'dnd'
                      ? 'bg-rose-500'
                      : currentUser.status === 'in_mic'
                      ? 'bg-purple-500 animate-pulse'
                      : 'bg-emerald-500 animate-pulse'
                  }`} />
                  <span className={`truncate ${
                    !isEffectiveOnline
                      ? 'text-rose-600'
                      : !isBrowserOnline && socketState === 'reconnecting'
                      ? 'text-amber-600'
                      : currentUser.status === 'busy'
                      ? 'text-amber-600'
                      : currentUser.status === 'dnd'
                      ? 'text-rose-600'
                      : currentUser.status === 'in_mic'
                      ? 'text-purple-600'
                      : 'text-emerald-600'
                  }`}>
                    {!isEffectiveOnline
                      ? 'غير متصل'
                      : !isBrowserOnline && socketState === 'reconnecting'
                      ? 'جاري إعادة الاتصال...'
                      : currentUser.status === 'busy'
                      ? 'مشغول'
                      : currentUser.status === 'dnd'
                      ? 'لا تزعجني'
                      : currentUser.status === 'in_mic'
                      ? 'في مجلس صوتي'
                      : currentUser.status === 'away'
                      ? 'بالخارج'
                      : 'متصل الآن'}
                  </span>
                </div>
              </button>
            </div>

            {/* Brand Logo & Name (Desktop lg+) */}
            <div className="hidden lg:flex items-center gap-2 shrink-0 bg-white/70 dark:bg-white/10 backdrop-blur-xs border border-purple-200/80 dark:border-white/20 rounded-xl px-2.5 h-9 shadow-2xs">
              <img
                src={appBrandIcon}
                alt="شات مصر"
                className="w-7 h-7 object-contain shrink-0"
              />
              <span className="text-xs sm:text-sm font-black text-[#2A1747] dark:text-amber-50 whitespace-nowrap">
                شات مصر
              </span>
            </div>

            {/* Desktop Economy & Rank Strip (md+) */}
            <div className="hidden md:flex items-center gap-1.5 shrink-0">
              {onOpenLeaderboard && (
                <button
                  type="button"
                  onClick={onOpenLeaderboard}
                  title="قائمة الكبار - التوب 10"
                  className="h-9 px-2.5 rounded-xl bg-gradient-to-r from-amber-50 to-yellow-50 hover:from-amber-100 hover:to-yellow-100 border border-amber-200/90 text-amber-800 active:scale-95 transition-all flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer shadow-2xs"
                >
                  <Trophy strokeWidth={2} className="w-3.5 h-3.5 text-amber-600 shrink-0 opacity-100 saturate-110 brightness-105" />
                  <span className="text-xs font-black">الكبار</span>
                </button>
              )}

              {!isOwner && (
                <button 
                  type="button"
                  onClick={onOpenVip}
                  title="ترقية الرتبة VIP"
                  className="h-9 px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200/90 text-amber-700 active:scale-95 transition-all flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer shadow-2xs"
                >
                  <Crown strokeWidth={2} className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0 opacity-100 saturate-110 brightness-105" />
                  <span className="text-xs font-black">VIP</span>
                </button>
              )}

              {isOwner && onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  title="لوحة تحكم المدير والإشراف العام"
                  className="relative h-9 px-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200/90 text-rose-700 active:scale-95 transition-all flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer shadow-2xs"
                >
                  <ShieldCheck strokeWidth={2} className="w-3.5 h-3.5 text-rose-600 shrink-0 opacity-100 saturate-110 brightness-105" />
                  <span className="text-[11px] font-black">الإدارة</span>
                  {adminPendingCount > 0 && (
                    <span className="min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[9.5px] font-black flex items-center justify-center shadow border border-white tabular-nums animate-pulse">
                      {adminPendingCount > 99 ? '99+' : adminPendingCount}
                    </span>
                  )}
                </button>
              )}

              {!isOwner && (
                <button 
                  type="button"
                  onClick={onOpenWallet}
                  title="المحفظة وشحن الكوينز"
                  className="h-9 px-2.5 rounded-xl bg-amber-50/95 hover:bg-amber-100 border border-amber-200/90 text-amber-800 text-xs font-black flex items-center gap-1 transition-colors shrink-0 whitespace-nowrap tabular-nums cursor-pointer shadow-2xs"
                >
                  <span>🪙</span>
                  <span>{currentUser.coins.toLocaleString()}</span>
                </button>
              )}
            </div>

          </div>

          {/* Left Side (in RTL): Symmetrical Action Icons Toolbar + Far-Left Menu */}
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">

            {/* Incoming Messages Side Drawer Trigger + Unread Private Messages Badge */}
            {(() => {
              const combinedPrivateBadge = totalUnreadMessagesCount;
              return (
                <button
                  type="button"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    onOpenMessagesTab?.();
                  }}
                  title="الرسائل الخاصة والأصدقاء"
                  aria-label="الرسائل الخاصة والأصدقاء"
                  className={`relative h-8 px-1.5 sm:px-2 rounded-xl border flex items-center justify-center gap-1 transition-all shrink-0 active:scale-95 cursor-pointer ${
                    combinedPrivateBadge > 0
                      ? 'bg-white hover:bg-sky-50 border-white text-[#0F5AA8] shadow-sm'
                      : 'bg-white/90 hover:bg-white border-white/80 text-[#1565C0] shadow-xs'
                  }`}
                >
                  <MessageCircle strokeWidth={2.2} className="w-3.5 h-3.5 opacity-100 saturate-110 brightness-105 shrink-0" />
                  <span className="hidden sm:inline text-xs font-black">الخاص</span>
                  {combinedPrivateBadge > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center shadow border border-white tabular-nums">
                      {combinedPrivateBadge > 99 ? '99+' : combinedPrivateBadge}
                    </span>
                  )}
                </button>
              );
            })()}
            
            {/* Friend Requests Button */}
            <button 
              type="button"
              onClick={onOpenFriendRequests}
              title="طلبات الصداقة"
              className="relative w-7 h-8 sm:w-8 rounded-xl bg-white/90 hover:bg-white border border-white/80 text-indigo-700 flex items-center justify-center transition-all shrink-0 active:scale-95 cursor-pointer shadow-xs"
            >
              <UserPlus strokeWidth={2} className="w-3.5 h-3.5 opacity-100 saturate-110 brightness-105" />
              {pendingFriendRequestsCount > 0 && (
                <span className="absolute -top-1 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center shadow border border-white tabular-nums">
                  {pendingFriendRequestsCount > 99 ? '99+' : pendingFriendRequestsCount}
                </span>
              )}
            </button>

            {/* Notifications Bell Button (Stories, Forum & Updates only) */}
            <button 
              type="button"
              onClick={onOpenNotifications}
              className="relative w-7 h-8 sm:w-8 flex items-center justify-center rounded-xl bg-white/80 hover:bg-white dark:bg-white/15 dark:hover:bg-white/25 border border-purple-200/80 dark:border-white/25 text-[#2A1747] dark:text-amber-50 transition-all shrink-0 active:scale-95 cursor-pointer backdrop-blur-xs shadow-2xs"
              title="الإشعارات"
              aria-label="الإشعارات"
            >
              <Bell strokeWidth={2} className="w-3.5 h-3.5 opacity-100 saturate-110 brightness-105" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center shadow border border-white tabular-nums">
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              )}
            </button>

            {/* Real Connected Users Side Drawer Trigger */}
            <button 
              type="button"
              onClick={onOpenOnlineUsers}
              className="h-8 flex items-center gap-0.5 sm:gap-1 px-1.5 rounded-xl bg-emerald-50 hover:bg-white border border-emerald-200/90 text-emerald-800 text-[10.5px] font-black active:scale-95 transition-all shrink-0 whitespace-nowrap tabular-nums cursor-pointer shadow-xs"
              title="المتصلون الآن"
            >
              <Users strokeWidth={2} className="w-3 h-3 text-emerald-600 shrink-0 opacity-100 saturate-110 brightness-105" />
              <span>{Math.max(0, onlineUsersCount)}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
            </button>

            {/* Share Button (Desktop/Tablet sm+, inside More menu on small mobile) */}
            <button 
              type="button"
              onClick={handleShare}
              className="hidden sm:flex w-8 h-8 items-center justify-center rounded-xl bg-white/80 hover:bg-white dark:bg-white/15 dark:hover:bg-white/25 border border-purple-200/80 dark:border-white/25 text-[#2A1747] dark:text-amber-50 transition-colors shrink-0 active:scale-95 cursor-pointer backdrop-blur-xs shadow-2xs"
              title="مشاركة رابط المنصة"
            >
              <Share2 strokeWidth={2} className="w-3.5 h-3.5 opacity-100 saturate-110 brightness-105" />
            </button>

            {/* Far-Left More Options Menu Toggle Button (...) */}
            <div className="relative shrink-0" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setIsMoreMenuOpen((prev) => !prev);
                }}
                className="w-7 h-8 sm:w-8 flex items-center justify-center rounded-xl bg-white/80 hover:bg-white dark:bg-white/15 dark:hover:bg-white/25 text-[#2A1747] dark:text-amber-50 border border-purple-200/80 dark:border-white/25 transition-all active:scale-95 shrink-0 cursor-pointer backdrop-blur-xs shadow-2xs"
                title="خيارات إضافية"
                aria-label="القائمة والخيارات الإضافية"
              >
                <MoreVertical strokeWidth={2} className="w-3.5 h-3.5 opacity-100 saturate-110 brightness-105" />
              </button>

              {/* Floating Dropdown Menu */}
              {isMoreMenuOpen && (
                <div 
                  className="absolute left-0 mt-1.5 w-52 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 space-y-1 z-[100] text-right animate-in fade-in zoom-in-95"
                  onClick={() => setIsMoreMenuOpen(false)}
                >
                  {/* Mobile-only quick actions */}
                  {!isOwner && (
                    <button
                      type="button"
                      onClick={onOpenWallet}
                      className="md:hidden w-full px-3 py-2 rounded-xl hover:bg-amber-50 text-amber-800 text-xs font-black flex items-center justify-between transition"
                    >
                      <span className="flex items-center gap-2">
                        <span>🪙</span>
                        <span>المحفظة والكوينز</span>
                      </span>
                      <span className="tabular-nums text-[11px] bg-amber-100 px-1.5 py-0.5 rounded-md">
                        {currentUser.coins.toLocaleString()}
                      </span>
                    </button>
                  )}

                  {onOpenLeaderboard && (
                    <button
                      type="button"
                      onClick={onOpenLeaderboard}
                      className="md:hidden w-full px-3 py-2 rounded-xl hover:bg-amber-50 text-amber-800 text-xs font-black flex items-center gap-2 transition"
                    >
                      <Trophy className="w-3.5 h-3.5 text-amber-600" />
                      <span>الكبار (التوب 10)</span>
                    </button>
                  )}

                  {!isOwner && (
                    <button
                      type="button"
                      onClick={onOpenVip}
                      className="md:hidden w-full px-3 py-2 rounded-xl hover:bg-amber-50 text-amber-700 text-xs font-black flex items-center gap-2 transition"
                    >
                      <Crown className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                      <span>ترقية VIP</span>
                    </button>
                  )}

                  {isOwner && onOpenAdmin && (
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="md:hidden w-full px-3 py-2 rounded-xl hover:bg-rose-50 text-rose-700 text-xs font-black flex items-center justify-between transition"
                    >
                      <span className="flex items-center gap-2">
                        <ShieldCheck className="w-3.5 h-3.5 text-rose-600" />
                        <span>لوحة الإدارة</span>
                      </span>
                      {adminPendingCount > 0 && (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[9.5px] font-black flex items-center justify-center tabular-nums">
                          {adminPendingCount > 99 ? '99+' : adminPendingCount}
                        </span>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onOpenRadio}
                    className="md:hidden w-full px-3 py-2 rounded-xl hover:bg-rose-50 dark:hover:bg-slate-800 text-rose-700 dark:text-rose-300 text-xs font-black flex items-center justify-between transition"
                  >
                    <span className="flex items-center gap-2">
                      <Radio className="w-3.5 h-3.5 text-orange-500" />
                      <span>راديو الطرب</span>
                    </span>
                    {isRadioPlaying && <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>}
                  </button>

                  <button
                    type="button"
                    onClick={handleShare}
                    className="sm:hidden w-full px-3 py-2 rounded-xl hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-2 transition"
                  >
                    <Share2 className="w-3.5 h-3.5 text-indigo-600" />
                    <span>مشاركة الرابط</span>
                  </button>

                  {onOpenSupport && (
                    <button
                      type="button"
                      onClick={onOpenSupport}
                      className="w-full px-3 py-2 rounded-xl hover:bg-emerald-50 text-emerald-700 text-xs font-bold flex items-center gap-2 transition"
                    >
                      <LifeBuoy className="w-3.5 h-3.5 text-emerald-600" />
                      <span>الدعم والتواصل</span>
                    </button>
                  )}

                  {onToggleDarkMode && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isDarkMode}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleDarkMode();
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-between transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        {isDarkMode ? (
                          <Sun className="w-3.5 h-3.5 text-amber-400" />
                        ) : (
                          <Moon className="w-3.5 h-3.5 text-indigo-600" />
                        )}
                        <span>{isDarkMode ? 'الوضع النهاري' : 'الوضع الليلي'}</span>
                      </span>
                      <span
                        className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                          isDarkMode ? 'bg-indigo-600 justify-end' : 'bg-slate-300 justify-start'
                        }`}
                      >
                        <span className="w-4 h-4 rounded-full bg-white shadow-sm block" />
                      </span>
                    </button>
                  )}

                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="w-full px-3 py-2 rounded-xl hover:bg-indigo-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-2 transition"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>الإعدادات والمظهر</span>
                    </button>
                  )}

                  {onLogout && (
                    <button
                      type="button"
                      onClick={onLogout}
                      className="w-full px-3 py-2 rounded-xl hover:bg-rose-50 text-rose-600 text-xs font-bold flex items-center gap-2 transition border-t border-slate-100 pt-2"
                    >
                      <LogOut className="w-3.5 h-3.5 text-rose-500" />
                      <span>تسجيل الخروج</span>
                    </button>
                  )}
                </div>
              )}
            </div>

          </div>
        </div>

      </div>
    </header>
  );
});
