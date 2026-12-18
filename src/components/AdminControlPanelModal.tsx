import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  X,
  ShieldCheck,
  Crown,
  Ban,
  VolumeX,
  Volume2,
  Coins,
  Search,
  Check,
  Megaphone,
  RefreshCw,
  TrendingUp,
  ShieldAlert,
  Flag,
  Trash2,
  EyeOff,
  Activity,
  Server,
  Database,
  MessageSquareLock,
  Loader2,
  BadgeCheck,
  HardDrive,
  RotateCcw,
  UserCog,
  Clock,
  Edit3,
  Plus,
  Minus,
  Upload,
  Users,
  Maximize2,
  Radio,
  Image as ImageIcon,
  Gift,
  Share2,
  ArrowRight,
} from 'lucide-react';
import { User, UserRole, UserReport, Message, BackupSnapshot } from '../types/chat';
import {
  adminUpdateUser,
  adminAdjustUserCoins,
  subscribeToAllUsers,
  sendFirestoreMessage,
  subscribeToPendingPayments,
  approvePendingPayment,
  rejectPendingPayment,
  PendingPaymentOrder,
  subscribeToUserReports,
  resolveUserReportStatus,
  purgeRoomMessages,
  subscribeAllDirectChatsForOwner,
  subscribeDirectMessagesSilentForOwner,
  fetchFullDirectConversationForOwner,
  checkFirestoreHealth,
  subscribeToRealtimeFirestoreHealth,
  SecretDirectChatThread,
  pushAppUpdateNotice,
  subscribeToRemoteAppVersion,
  setRemoteUpdateNotificationsEnabled,
  createDailyBackupSnapshot,
  subscribeToBackups,
  restoreDailyBackupSnapshot,
  AdminTickerPayload,
  publishAdminTicker,
  stopAdminTicker,
  subscribeToAdminTicker,
  subscribeToOwnerAuditLedgers,
  OwnerAuditLedgersSnapshot,
  broadcastOwnerAnnouncement,
  auth,
} from '../services/firebase';
import { formatArabicDateTime, formatArabicTime } from '../utils/dateFormat';
import { realtimeSocket } from '../services/realtimeSocket';
import { isUserAdminOrOwner, isUserAdmin, PRIMARY_OWNER_EMAIL, VIP_TIERS } from '../data/seedData';
import { getRankDisplayMeta, isPaidMembershipRole } from '../utils/userRanks';
import { compressImageFile } from '../utils/imageCompression';
import { isUserTrulyOnline, getServerNowMs } from '../utils/presenceStatus';
import { AvatarWithFrame } from './AvatarWithFrame';
import { AdminBadWordsManager } from './AdminBadWordsManager';
import { ActivityReport } from './ActivityReport';
import { VerifiedBadge } from '../utils/verifiedBadge';
import { maskPhone } from '../utils/maskData';
import { toast } from '../utils/appToast';

const ROLE_OPTIONS: Array<{ value: UserRole; label: string; badge: string }> = [
  { value: 'guest', label: 'زائر', badge: '' },
  { value: 'member', label: 'عضو (جوجل)', badge: '' },
  { value: 'vip_bronze', label: '🥉 برونزي VIP', badge: '🥉 برونزي VIP' },
  { value: 'vip_silver', label: '🥈 فضي VIP', badge: '🥈 فضي VIP' },
  { value: 'vip_gold', label: '👑 ذهبي VIP', badge: '👑 ذهبي VIP' },
  { value: 'vip_diamond', label: '💎 ماسي VIP', badge: '💎 ماسي VIP' },
  { value: 'admin', label: 'مشرف عام 🛡️', badge: 'مشرف عام 🛡️' },
];

export type AdminPanelTab =
  | 'users'
  | 'user_reports'
  | 'payments'
  | 'bad_words'
  | 'reports'
  | 'secret_pms'
  | 'backups'
  | 'trials_referrals';

interface AdminUserRowProps {
  user: User;
  nowServerMs: number;
  isPrimaryOwner: boolean;
  onOpenControl: (user: User) => void;
  onSetRole: (user: User, newRole: UserRole, badgeName: string) => void;
  onAddCoins: (user: User, amount: number) => void;
  onToggleVerified: (user: User) => void;
  onToggleMute: (user: User) => void;
  onToggleBan: (user: User) => void;
}

const AdminUserRow: React.FC<AdminUserRowProps> = React.memo(({
  user,
  nowServerMs,
  isPrimaryOwner,
  onOpenControl,
  onSetRole,
  onAddCoins,
  onToggleVerified,
  onToggleMute,
  onToggleBan,
}) => {
  const rankMeta = getRankDisplayMeta(user.role, user.vipBadge);
  const isTempBanned =
    !user.isBanned &&
    typeof user.bannedUntil === 'number' &&
    user.bannedUntil > nowServerMs;
  const userBannedNow = Boolean(user.isBanned || isTempBanned);

  return (
    <div
      className={`p-3.5 rounded-2xl border bg-white transition-all shadow-2xs ${
        userBannedNow
          ? 'border-rose-300 bg-rose-50/40'
          : user.isMuted
          ? 'border-amber-300 bg-amber-50/40'
          : 'border-slate-200 hover:border-indigo-200'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <AvatarWithFrame user={user} size="md" showOnlineDot />
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <h4 className={`text-sm ${rankMeta.nameColorClass}`}>{user.name}</h4>
              <VerifiedBadge verified={user.verified} size="xs" />
              <span className="text-xs">{user.countryFlag || '🇪🇬'}</span>

              {rankMeta.isPrivileged ? (
                <span className={`px-2 py-0.5 rounded-lg font-black text-[10px] border ${rankMeta.badgeClass}`}>
                  {rankMeta.label}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-bold text-[10px] border border-slate-200">
                  {rankMeta.label}
                </span>
              )}

              {user.isBanned && (
                <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-black text-[9px]">
                  حظر دائم 🚫
                </span>
              )}

              {isTempBanned && user.bannedUntil && (
                <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white font-black text-[9px]">
                  حظر مؤقت حتى {formatArabicDateTime(user.bannedUntil)} ⏳
                </span>
              )}

              {user.isMuted && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white font-black text-[9px]">
                  مكتوم 🔇
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 mt-1">
              <span className="flex items-center gap-1 text-amber-700 font-bold">
                <Coins className="w-3 h-3 text-amber-500" />
                {user.coins?.toLocaleString() || 0} كوينز
              </span>
              <span>المعرف: {user.id}</span>
              {user.badges && user.badges.length > 0 && (
                <span className="text-indigo-700 font-medium">
                  الشارات: {user.badges.join(' • ')}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenControl(user)}
            className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-black flex items-center gap-1 shadow-xs active:scale-95 transition-all cursor-pointer"
          >
            <UserCog className="w-3.5 h-3.5" />
            <span>تحكم وتعديل</span>
          </button>

          <select
            aria-label={`تغيير رتبة ${user.name}`}
            value={user.role || 'member'}
            disabled={!isPrimaryOwner || user.role === 'owner'}
            onChange={(e) => {
              const selectedRole = e.target.value as UserRole;
              const opt = ROLE_OPTIONS.find((r) => r.value === selectedRole);
              onSetRole(user, selectedRole, opt?.badge || '');
            }}
            className="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 text-[11px] font-black cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-400"
          >
            {user.role === 'owner' && (
              <option value="owner">المالك 👑</option>
            )}
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {isPrimaryOwner && (
            <button
              type="button"
              onClick={() => onAddCoins(user, 1000)}
              title="إضافة 1,000 كوينز للحساب"
              className="px-2 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-[10px] font-black flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
            >
              <span>+1,000</span>
              <span>🪙</span>
            </button>
          )}

          {isPrimaryOwner && (
            <button
              type="button"
              onClick={() => onToggleVerified(user)}
              title={user.verified ? 'إزالة شارة التوثيق' : 'توثيق الحساب بالشارة الزرقاء'}
              className={`px-2 py-1.5 rounded-xl border text-[10px] font-black flex items-center gap-1 active:scale-95 transition-all cursor-pointer ${
                user.verified
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200'
              }`}
            >
              <BadgeCheck className="w-3.5 h-3.5" />
              <span>{user.verified ? 'موثق ✓' : 'توثيق'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleMute(user)}
            title={user.isMuted ? 'إلغاء الكتم' : 'كتم العضو'}
            className={`p-1.5 rounded-xl border text-xs font-bold active:scale-95 transition-all cursor-pointer ${
              user.isMuted
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900 border-slate-200'
            }`}
          >
            {user.isMuted ? (
              <VolumeX className="w-3.5 h-3.5" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleBan(user)}
            title={userBannedNow ? 'فك الحظر' : 'حظر العضو'}
            className={`px-2.5 py-1.5 rounded-xl border text-[10px] font-black flex items-center gap-1 active:scale-95 transition-all cursor-pointer ${
              userBannedNow
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
            }`}
          >
            <Ban className="w-3 h-3" />
            <span>{userBannedNow ? 'فك الحظر' : 'حظر'}</span>
          </button>
        </div>
      </div>
    </div>
  );
});

interface AdminControlPanelModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  allUsers: User[];
  hasLoadedUsers?: boolean;
  onUserModified?: (updatedUser: Partial<User> & { id: string }) => void;
  initialTab?: AdminPanelTab;
  pendingPaymentsCountExternal?: number;
  pendingReportsCountExternal?: number;
  registeredUsersCount?: number;
  cumulativeVisitorsCount?: number;
  onlineUsersCount?: number;
  onlineUsersList?: User[];
}

export const AdminControlPanelModal: React.FC<AdminControlPanelModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  allUsers,
  hasLoadedUsers = false,
  onUserModified,
  initialTab,
  pendingPaymentsCountExternal,
  pendingReportsCountExternal,
  registeredUsersCount,
  cumulativeVisitorsCount,
  onlineUsersCount,
  onlineUsersList,
}) => {
  const isAdminOrOwner = isUserAdminOrOwner(currentUser) || isUserAdmin(currentUser);
  const isPrimaryOwner =
    currentUser.role === 'owner' ||
    currentUser.email?.toLowerCase() === PRIMARY_OWNER_EMAIL.toLowerCase();

  const [activeTab, setActiveTab] = useState<AdminPanelTab>(initialTab || 'users');
  const [sectionModalTab, setSectionModalTab] = useState<AdminPanelTab | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'online' | 'privileged' | 'restricted'>('all');
  const [broadcastText, setBroadcastText] = useState('');
  const [appUpdateMsg, setAppUpdateMsg] = useState('');
  const [tickerText, setTickerText] = useState('');
  const [tickerCategory, setTickerCategory] = useState<'promotion' | 'announcement' | 'alert'>('promotion');
  const [tickerDurationMin, setTickerDurationMin] = useState<number>(60);
  const [activeAdminTicker, setActiveAdminTicker] = useState<AdminTickerPayload | null>(null);
  const [isPublishingTicker, setIsPublishingTicker] = useState(false);
  const [remoteNotifsEnabled, setRemoteNotifsEnabled] = useState(true);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [aiBotsEnabled, setAiBotsEnabled] = useState(false);
  const [aiBotsThreshold, setAiBotsThreshold] = useState(50);
  const [aiBotsSelected, setAiBotsSelected] = useState<string[]>(['ahmed','omar','youssef','karim','ziad','sara','nour','malak','jana','farah']);
  const [aiBotsSaving, setAiBotsSaving] = useState(false);
  const aiBotOptions = [
    ['ahmed','أحمد'],['omar','عمر'],['youssef','يوسف'],['karim','كريم'],['ziad','زياد'],
    ['sara','سارة'],['nour','نور'],['malak','ملك'],['jana','جنى'],['farah','فرح'],
  ] as const;
  useEffect(() => {
    const signedInUser = auth?.currentUser;
    if (sectionModalTab !== 'ai_bots' || !signedInUser || !isPrimaryOwner) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await signedInUser.getIdToken();
        const response = await fetch('https://us-central1-shatmasr-c7e60.cloudfunctions.net/aiBotsAdmin', {
          headers: { authorization: `Bearer ${token}` },
        });
        const result = await response.json();
        if (!response.ok || !result.success || cancelled) return;
        const config = result.config || {};
        setAiBotsEnabled(config.enabled === true);
        setAiBotsThreshold(Math.max(1, Number(config.autoStopAtRealOnlineMembers) || 50));
        if (Array.isArray(config.bots)) {
          setAiBotsSelected(config.bots.filter((item: any) => item?.enabled === true).map((item: any) => String(item.id)));
        }
      } catch (error) {
        console.warn('Could not load AI companion settings:', error);
      }
    })();
    return () => { cancelled = true; };
  }, [sectionModalTab, isPrimaryOwner]);

  const saveAiBotsConfig = async () => {
    if (!auth?.currentUser) { toast.error('سجل دخول المالك أولاً'); return; }
    setAiBotsSaving(true);
    try {
      const token = await auth.currentUser.getIdToken(true);
      const response = await fetch('https://us-central1-shatmasr-c7e60.cloudfunctions.net/aiBotsAdmin', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({
          enabled: aiBotsEnabled,
          autoStopAtRealOnlineMembers: aiBotsThreshold,
          bots: aiBotOptions.map(([id]) => ({ id, enabled: aiBotsSelected.includes(id) })),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'تعذر حفظ الإعدادات');
      toast.success('تم حفظ إعدادات البوتات. يلزم نشر وظائف Firebase وتعيين مفتاح Gemini لتعمل الردود.');
    } catch (error: any) {
      toast.error(error?.message || 'تعذر حفظ إعدادات البوتات');
    } finally {
      setAiBotsSaving(false);
    }
  };
  const [liveFsUsers, setLiveFsUsers] = useState<User[]>([]);
  const [usersList, setUsersList] = useState<User[]>(allUsers);
  const [pendingPayments, setPendingPayments] = useState<PendingPaymentOrder[]>([]);
  const [hasLoadedPaymentsTab, setHasLoadedPaymentsTab] = useState(false);
  const [userReports, setUserReports] = useState<UserReport[]>([]);
  const [hasLoadedReportsTab, setHasLoadedReportsTab] = useState(false);

  // Selected Member Full-Control Modal State
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editCountryFlag, setEditCountryFlag] = useState('🇪🇬');
  const [editStatus, setEditStatus] = useState<User['status']>('online');
  const [editRole, setEditRole] = useState<UserRole>('member');
  const [editVipBadge, setEditVipBadge] = useState('');
  const [banReasonInput, setBanReasonInput] = useState('');
  const [coinsAmountInput, setCoinsAmountInput] = useState('500');
  const [coinsNoteInput, setCoinsNoteInput] = useState('');
  const [isSavingMemberEdit, setIsSavingMemberEdit] = useState(false);

  // Live Health Status
  const [healthChecking, setHealthChecking] = useState(false);
  const [serverHealth, setServerHealth] = useState<{ ok: boolean; latencyMs: number }>({ ok: false, latencyMs: 0 });
  const [dbHealth, setDbHealth] = useState<{ ok: boolean; latencyMs: number; projectId: string }>({
    ok: false,
    latencyMs: 0,
    projectId: 'shat-masr-live',
  });

  // Secret PM Inspector (Primary Owner Only)
  const [secretThreads, setSecretThreads] = useState<SecretDirectChatThread[]>([]);
  const [selectedThread, setSelectedThread] = useState<SecretDirectChatThread | null>(null);
  const [secretMessages, setSecretMessages] = useState<Message[]>([]);
  const [loadingSecretMsgs, setLoadingSecretMsgs] = useState(false);
  const [fullInspectorOpen, setFullInspectorOpen] = useState(false);
  const [fullInspectorMessages, setFullInspectorMessages] = useState<Message[]>([]);
  const [loadingFullInspector, setLoadingFullInspector] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const inspectorMsgRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Backups & Restore (Primary Owner Only)
  const [backupsList, setBackupsList] = useState<BackupSnapshot[]>([]);
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [confirmRestoreSnapshot, setConfirmRestoreSnapshot] = useState<BackupSnapshot | null>(null);
  const [receiptPreviewOrder, setReceiptPreviewOrder] = useState<PendingPaymentOrder | null>(null);
  const [auditLedgers, setAuditLedgers] = useState<OwnerAuditLedgersSnapshot>({
    freeTrials: [],
    referrals: [],
    transactions: [],
  });

  const runHealthChecks = useCallback(async () => {
    setHealthChecking(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    try {
      const t0 = performance.now();
      const apiPromise = fetch('/api/health', {
        cache: 'no-store',
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`health_http_${response.status}`);
          }
          const payload = await response.json().catch(() => null);
          if (payload?.status !== 'ok') {
            throw new Error('health_invalid_response');
          }
          return { ok: true, latencyMs: Math.max(1, Math.round(performance.now() - t0)) };
        })
        .catch(() => ({ ok: false, latencyMs: Math.max(1, Math.round(performance.now() - t0)) }));

      const [apiRes, fsRes] = await Promise.all([
        apiPromise,
        checkFirestoreHealth().catch(() => ({
          ok: false,
          latencyMs: Math.max(1, Math.round(performance.now() - t0)),
          projectId: 'unknown',
        })),
      ]);
      setServerHealth(apiRes);
      setDbHealth(fsRes);
    } finally {
      clearTimeout(timeoutId);
      setHealthChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setSectionModalTab(null);
      return;
    }
    if (initialTab) {
      setActiveTab(initialTab);
      if (initialTab !== 'users') {
        setSectionModalTab(initialTab);
      }
    }
  }, [isOpen, initialTab]);

  // Single authoritative unified users source merging App directory + live Firestore directory + live online users
  useEffect(() => {
    const mergedMap = new Map<string, User>();
    const onlineIds = new Set<string>(
      (onlineUsersList || []).filter((u) => u?.id).map((u) => u.id)
    );
    const hasAuthoritativeOnlineList = Array.isArray(onlineUsersList);

    allUsers.forEach((u) => {
      if (u?.id) mergedMap.set(u.id, u);
    });
    liveFsUsers.forEach((u) => {
      if (u?.id) {
        mergedMap.set(u.id, { ...(mergedMap.get(u.id) || {}), ...u });
      }
    });
    (onlineUsersList || []).forEach((ou) => {
      if (ou?.id) {
        mergedMap.set(ou.id, {
          ...(mergedMap.get(ou.id) || {}),
          ...ou,
          isOnline: true,
        });
      }
    });

    if (hasAuthoritativeOnlineList) {
      mergedMap.forEach((u, id) => {
        if (!onlineIds.has(id) && u.isOnline) {
          mergedMap.set(id, { ...u, isOnline: false, status: 'offline' });
        }
      });
    }

    const nextList = Array.from(mergedMap.values());
    if (nextList.length > 0) {
      setUsersList((prev) => (nextList.length <= 1 && prev.length > 1 ? prev : nextList));
    }
  }, [allUsers, liveFsUsers, onlineUsersList]);

  // Lightweight core health & remote version check (only when modal is open)
  useEffect(() => {
    if (!isOpen || !isAdminOrOwner) return;
    runHealthChecks();

    const unsubHealth = subscribeToRealtimeFirestoreHealth((health) => {
      setDbHealth({
        ok: health.ok,
        latencyMs: health.latencyMs,
        projectId: health.projectId,
      });
    });

    const unsubRemoteVer = subscribeToRemoteAppVersion((cfg) => {
      setRemoteNotifsEnabled(cfg.notificationsEnabled);
    });

    const unsubTicker = subscribeToAdminTicker((t) => {
      setActiveAdminTicker(t);
    });

    return () => {
      unsubHealth();
      unsubRemoteVer();
      unsubTicker();
    };
  }, [isOpen, isAdminOrOwner, runHealthChecks]);

  const activeSection = sectionModalTab || activeTab;

  // Unified live directory listener when panel is open
  useEffect(() => {
    if (!isOpen || !isAdminOrOwner) return;
    let settled = hasLoadedUsers;
    const safetyTimer = setTimeout(() => {
      settled = true;
    }, 3500);
    const unsubUsers = subscribeToAllUsers((liveUsers) => {
      const deduped = new Map<string, User>();
      (liveUsers || []).forEach((u) => {
        if (u?.id) deduped.set(u.id, u);
      });
      const nextList = Array.from(deduped.values());
      if (nextList.length > 0 || settled) {
        setLiveFsUsers((prev) => {
          if (nextList.length === 0 && prev.length > 0 && !settled) return prev;
          if (nextList.length <= 1 && prev.length > 1 && !settled) return prev;
          return nextList;
        });
      }
      settled = true;
      clearTimeout(safetyTimer);
    });
    return () => {
      clearTimeout(safetyTimer);
      unsubUsers();
    };
  }, [isOpen, isAdminOrOwner, hasLoadedUsers]);

  // Section-scoped pending payments listener
  useEffect(() => {
    if (!isOpen || !isAdminOrOwner || activeSection !== 'payments') return;
    const unsubPay = subscribeToPendingPayments((orders) => {
      setPendingPayments(orders);
      setHasLoadedPaymentsTab(true);
    });
    return () => unsubPay();
  }, [isOpen, isAdminOrOwner, activeSection]);

  // Section-scoped user reports listener
  useEffect(() => {
    if (!isOpen || !isAdminOrOwner || activeSection !== 'user_reports') return;
    const unsubReports = subscribeToUserReports((reports) => {
      setUserReports(reports);
      setHasLoadedReportsTab(true);
    });
    return () => unsubReports();
  }, [isOpen, isAdminOrOwner, activeSection]);

  // Section-scoped Secret PM threads listener (Primary Owner Only)
  useEffect(() => {
    if (!isOpen || !isAdminOrOwner || !isPrimaryOwner || activeSection !== 'secret_pms') return;
    const unsubSecret = subscribeAllDirectChatsForOwner(currentUser.email || true, (threads) => {
      setSecretThreads(threads);
    });
    return () => unsubSecret();
  }, [isOpen, isAdminOrOwner, isPrimaryOwner, activeSection, currentUser.email]);

  // Live Backups count & list listener while panel is open (Primary Owner Only)
  useEffect(() => {
    if (!isOpen || !isAdminOrOwner || !isPrimaryOwner) return;
    const unsubBackups = subscribeToBackups((items) => {
      setBackupsList(items || []);
    });
    return () => unsubBackups();
  }, [isOpen, isAdminOrOwner, isPrimaryOwner]);

  // Section-scoped Trials, Referrals & Transactions audit ledger (Primary Owner Only)
  useEffect(() => {
    if (!isOpen || !isAdminOrOwner || !isPrimaryOwner || activeSection !== 'trials_referrals') return;
    const unsubLedgers = subscribeToOwnerAuditLedgers((snapshot) => {
      setAuditLedgers(snapshot);
    });
    return () => unsubLedgers();
  }, [isOpen, isAdminOrOwner, isPrimaryOwner, activeSection]);

  const showNotification = useCallback((msg: string) => {
    setActionNotice(msg);
    setTimeout(() => setActionNotice(null), 3200);
  }, []);

  // Real-time Silent Secret Messages subscription when owner selects a thread
  useEffect(() => {
    if (!isOpen || !isPrimaryOwner || activeSection !== 'secret_pms' || !selectedThread?.chatId) {
      if (!selectedThread) setSecretMessages([]);
      setLoadingSecretMsgs(false);
      return;
    }
    setLoadingSecretMsgs(true);
    const fallbackTimer = setTimeout(() => setLoadingSecretMsgs(false), 3500);
    const unsub = subscribeDirectMessagesSilentForOwner(
      selectedThread.chatId,
      currentUser.email || true,
      (msgs) => {
        clearTimeout(fallbackTimer);
        setSecretMessages(msgs);
        setLoadingSecretMsgs(false);
      }
    );
    return () => {
      clearTimeout(fallbackTimer);
      unsub();
    };
  }, [isOpen, isPrimaryOwner, activeSection, selectedThread?.chatId, currentUser.email]);

  const handleSelectSecretThread = useCallback((thread: SecretDirectChatThread) => {
    if (!isPrimaryOwner) return;
    setSelectedThread(thread);
    setFullInspectorOpen(false);
    setHighlightedMessageId(null);
  }, [isPrimaryOwner]);

  const handleOpenFullConversation = useCallback(async (focusMessageId?: string) => {
    if (!isPrimaryOwner || !selectedThread?.chatId) return;
    setHighlightedMessageId(focusMessageId || null);
    setFullInspectorOpen(true);
    setLoadingFullInspector(true);
    setFullInspectorMessages(secretMessages);
    try {
      const fullList = await fetchFullDirectConversationForOwner(
        selectedThread.chatId,
        currentUser.email || true
      );
      const mergedMap = new Map<string, Message>();
      secretMessages.forEach((m) => {
        if (m?.id) mergedMap.set(m.id, m);
      });
      fullList.forEach((m) => {
        if (m?.id) mergedMap.set(m.id, { ...mergedMap.get(m.id), ...m });
      });
      const sorted = Array.from(mergedMap.values()).sort(
        (a, b) => (a.createdAt || a.timestamp || 0) - (b.createdAt || b.timestamp || 0)
      );
      setFullInspectorMessages(sorted);
    } finally {
      setLoadingFullInspector(false);
    }
  }, [isPrimaryOwner, selectedThread?.chatId, currentUser.email, secretMessages]);

  useEffect(() => {
    if (!fullInspectorOpen || loadingFullInspector || !highlightedMessageId) return;
    const timer = setTimeout(() => {
      const targetEl = inspectorMsgRefs.current.get(highlightedMessageId);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [fullInspectorOpen, loadingFullInspector, highlightedMessageId, fullInspectorMessages.length]);

  // Approve Pending Payment (Coins or VIP)
  const handleApprovePayment = async (order: PendingPaymentOrder) => {
    const cleanUserId = String(order?.userId || '').trim();
    if (!cleanUserId || cleanUserId.includes('/')) {
      const msg = 'معرف العضو غير صالح — تعذر تنفيذ الترقية';
      toast.error(msg);
      showNotification(msg);
      return;
    }

    const vipBonus = order.vipTierId
      ? VIP_TIERS.find((t) => t.id === order.vipTierId)?.coinsBonus || 0
      : 0;
    const coinsToAdd =
      order.type === 'vip'
        ? (typeof order.coins === 'number' ? order.coins : vipBonus)
        : (order.coins ||
          (order.amount === 50
            ? 1000
            : order.amount === 100
            ? 3000
            : order.amount === 200
            ? 5000
            : order.amount === 350
            ? 10000
            : order.amount === 800
            ? 25000
            : Math.round(order.amount * 25)));

    try {
      await approvePendingPayment(
        order.id,
        cleanUserId,
        coinsToAdd,
        order.vipTierId,
        order.durationDays,
        order.offerType,
        {
          id: currentUser.id,
          name: currentUser.name,
          avatar: currentUser.avatar,
        }
      );
      setPendingPayments((prev) =>
        prev.map((p) => (p.id === order.id ? { ...p, status: 'approved' } : p))
      );
      showNotification(
        order.vipTierId
          ? `تمت الموافقة وتفعيل ترقية ${order.itemName || order.vipTierId}${coinsToAdd > 0 ? ` + ${coinsToAdd.toLocaleString()} كوينز` : ''} بنجاح! 👑`
          : `تمت الموافقة وإيداع +${coinsToAdd.toLocaleString()} كوينز في حساب العضو بنجاح! 🪙`
      );
    } catch (err: any) {
      const msg = err?.message || 'تعذر حفظ اعتماد الطلب والترقية في قاعدة البيانات';
      toast.error(msg);
      showNotification(msg);
    }
  };

  const handleRejectPayment = async (orderId: string) => {
    try {
      await rejectPendingPayment(orderId);
      setPendingPayments((prev) =>
        prev.map((p) => (p.id === orderId ? { ...p, status: 'rejected' } : p))
      );
      showNotification('تم رفض طلب الشحن.');
    } catch (err: any) {
      const msg = err?.message || 'تعذر رفض الطلب';
      toast.error(msg);
      showNotification(msg);
    }
  };

  // Upgrade User VIP / Admin Tier
  const handleSetRole = async (targetUser: User, newRole: UserRole, badgeName: string) => {
    // Role changes are owner-only at the handler boundary; UI disabling is not authorization.
    if (!isPrimaryOwner || targetUser?.role === 'owner' || (newRole === 'owner' && targetUser?.id !== currentUser.id)) {
      toast.error('تغيير الرتب متاح للمالك الأساسي فقط، ولا يمكن نقل ملكية الحساب من هنا');
      return;
    }
    const cleanTargetId = String(targetUser?.id || '').trim();
    if (!cleanTargetId || cleanTargetId.includes('/')) {
      const msg = 'معرف العضو غير صالح — تعذر تعديل الرتبة';
      toast.error(msg);
      showNotification(msg);
      return;
    }

    const frameStyle =
      newRole === 'owner'
        ? 'border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.85)]'
        : newRole === 'admin'
        ? 'border-indigo-400 shadow-[0_0_18px_rgba(99,102,241,0.7)]'
        : newRole === 'vip_diamond'
        ? 'border-cyan-400 shadow-[0_0_18px_rgba(6,182,212,0.8)]'
        : newRole === 'vip_gold'
        ? 'border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.6)]'
        : newRole === 'vip_silver'
        ? 'border-slate-300 shadow-[0_0_12px_rgba(148,163,184,0.6)]'
        : newRole === 'vip_bronze'
        ? 'border-orange-400 shadow-[0_0_12px_rgba(249,115,22,0.5)]'
        : '';

    const rankMeta = getRankDisplayMeta(newRole);
    const resolvedRank =
      badgeName ||
      (newRole === 'owner'
        ? 'المالك 👑'
        : newRole === 'admin'
        ? 'مشرف عام 🛡️'
        : newRole === 'member'
        ? 'عضو'
        : 'زائر');

    const updates: Partial<User> = {
      role: newRole,
      rank: resolvedRank,
      vipBadge: badgeName,
      nameColor: rankMeta.nameColorClass,
      frameStyle,
    };

    try {
      await adminUpdateUser(cleanTargetId, updates, {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorAvatar: currentUser.avatar,
        targetUserName: targetUser.name,
        actionType: 'role_change',
        reason: badgeName || newRole,
      });
      setUsersList((prev) => prev.map((u) => (u.id === cleanTargetId ? { ...u, ...updates } : u)));
      if (onUserModified) onUserModified({ id: cleanTargetId, ...updates });
      showNotification(
        newRole === 'member'
          ? `تم تعيين ${targetUser.name} كعضو عادي`
          : `تمت ترقية ${targetUser.name} إلى ${badgeName || resolvedRank} بنجاح! ⭐`
      );
    } catch (err: any) {
      const msg = err?.message || `تعذر حفظ ترقية ${targetUser.name} في قاعدة البيانات`;
      toast.error(msg);
      showNotification(msg);
    }
  };

  const isMemberBannedNow = (u: User): boolean =>
    Boolean(u.isBanned || (typeof u.bannedUntil === 'number' && u.bannedUntil > Date.now()));

  // Permanent Ban / Unban
  const handleToggleBan = async (targetUser: User, reason?: string) => {
    if (targetUser?.role === 'owner' || targetUser?.email?.toLowerCase() === PRIMARY_OWNER_EMAIL.toLowerCase()) {
      toast.error('حساب المالك الأساسي محمي من الحظر');
      return;
    }
    const cleanTargetId = String(targetUser?.id || '').trim();
    if (!cleanTargetId || cleanTargetId.includes('/')) {
      toast.error('معرف العضو غير صالح');
      return;
    }
    const currentlyBanned = isMemberBannedNow(targetUser);
    const finalReason = reason?.trim() || 'مخالفة قوانين المنصة';
    const updates: Partial<User> = currentlyBanned
      ? { isBanned: false, bannedUntil: null, banReason: '' }
      : { isBanned: true, bannedUntil: null, banReason: finalReason };

    try {
      await adminUpdateUser(cleanTargetId, updates, {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorAvatar: currentUser.avatar,
        targetUserName: targetUser.name,
        actionType: currentlyBanned ? 'unban_user' : 'ban_user',
        reason: currentlyBanned ? 'فك حظر من الإدارة' : finalReason,
      });
      setUsersList((prev) => prev.map((u) => (u.id === cleanTargetId ? { ...u, ...updates } : u)));
      if (onUserModified) onUserModified({ id: cleanTargetId, ...updates });
      showNotification(
        !currentlyBanned
          ? `تم حظر ${targetUser.name} من المنصة فورياً 🚫`
          : `تم فك حظر ${targetUser.name} بنجاح ✅`
      );
    } catch (err: any) {
      const msg = err?.message || 'تعذر تنفيذ إجراء الحظر في قاعدة البيانات';
      toast.error(msg);
      showNotification(msg);
    }
  };

  // Temporary Ban (1h / 24h / 7d)
  const handleTempBan = async (targetUser: User, durationMs: number, label: string, reason?: string) => {
    if (targetUser?.role === 'owner' || targetUser?.email?.toLowerCase() === PRIMARY_OWNER_EMAIL.toLowerCase()) {
      toast.error('حساب المالك الأساسي محمي من الحظر');
      return;
    }
    const cleanTargetId = String(targetUser?.id || '').trim();
    if (!cleanTargetId || cleanTargetId.includes('/')) {
      toast.error('معرف العضو غير صالح');
      return;
    }
    const bannedUntil = Date.now() + durationMs;
    const finalReason = reason?.trim() || `حظر مؤقت (${label})`;
    const updates: Partial<User> = {
      isBanned: false,
      bannedUntil,
      banReason: finalReason,
    };
    try {
      await adminUpdateUser(cleanTargetId, updates, {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorAvatar: currentUser.avatar,
        targetUserName: targetUser.name,
        actionType: 'temp_ban_user',
        reason: finalReason,
      });
      setUsersList((prev) => prev.map((u) => (u.id === cleanTargetId ? { ...u, ...updates } : u)));
      if (onUserModified) onUserModified({ id: cleanTargetId, ...updates });
      showNotification(`تم حظر ${targetUser.name} مؤقتاً لمدة ${label} ⏳`);
    } catch (err: any) {
      const msg = err?.message || 'تعذر تنفيذ الحظر المؤقت في قاعدة البيانات';
      toast.error(msg);
      showNotification(msg);
    }
  };

  // Open Full Member Editor Modal
  const openMemberControlModal = (member: User) => {
    setSelectedMemberId(member.id);
    setEditName(member.name || '');
    setEditAvatar(member.avatar || '');
    setEditBio(member.bio || '');
    setEditCountryFlag(member.countryFlag || '🇪🇬');
    setEditStatus(member.status || 'online');
    setEditRole(member.role || 'member');
    setEditVipBadge(member.vipBadge || '');
    setBanReasonInput(member.banReason || '');
    setCoinsAmountInput('500');
    setCoinsNoteInput('');
  };

  const handleUploadMemberAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressedDataUrl = await compressImageFile(file, {
        maxWidth: 400,
        maxHeight: 400,
        maxBytes: 120 * 1024,
        initialQuality: 0.8,
      });
      setEditAvatar(compressedDataUrl);
      showNotification('تم ضغط الصورة وتجهيزها — اضغط حفظ لتطبيق التعديل 📸');
    } catch {
      showNotification('تعذر قراءة الصورة المختارة');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveMemberProfileEdits = async (member: User) => {
    if (!editName.trim() || isSavingMemberEdit) return;
    setIsSavingMemberEdit(true);
    try {
      const updates: Partial<User> = {
        name: editName.trim(),
        avatar: editAvatar.trim(),
        bio: editBio.trim(),
        countryFlag: editCountryFlag.trim() || '🇪🇬',
        status: editStatus,
      };
      await adminUpdateUser(member.id, updates);
      setUsersList((prev) => prev.map((u) => (u.id === member.id ? { ...u, ...updates } : u)));
      if (onUserModified) onUserModified({ id: member.id, ...updates });
      showNotification(`تم حفظ بيانات العضو "${updates.name}" لحظياً ✅`);
    } catch (err: any) {
      const msg = err?.message || 'تعذر حفظ تعديلات العضو في قاعدة البيانات';
      toast.error(msg);
      showNotification(msg);
    } finally {
      setIsSavingMemberEdit(false);
    }
  };

  // Mute / Unmute
  const handleToggleMute = async (targetUser: User) => {
    if (targetUser?.role === 'owner' || targetUser?.email?.toLowerCase() === PRIMARY_OWNER_EMAIL.toLowerCase()) {
      toast.error('حساب المالك الأساسي محمي من الكتم');
      return;
    }
    const cleanTargetId = String(targetUser?.id || '').trim();
    if (!cleanTargetId || cleanTargetId.includes('/')) {
      toast.error('معرف العضو غير صالح');
      return;
    }
    const isNowMuted = !targetUser.isMuted;
    const updates = { isMuted: isNowMuted };

    try {
      await adminUpdateUser(cleanTargetId, updates, {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorAvatar: currentUser.avatar,
        targetUserName: targetUser.name,
        actionType: isNowMuted ? 'mute_user' : 'unmute_user',
        reason: isNowMuted ? 'كتم فوري من لوحة الإدارة' : 'فك الكتم من الإدارة',
      });
      setUsersList((prev) => prev.map((u) => (u.id === cleanTargetId ? { ...u, ...updates } : u)));
      if (onUserModified) onUserModified({ id: cleanTargetId, ...updates });
      showNotification(
        isNowMuted ? `تم كتم صوت ورسائل ${targetUser.name} 🔇` : `تم إلغاء كتم ${targetUser.name} 🔊`
      );
    } catch (err: any) {
      const msg = err?.message || 'تعذر تنفيذ إجراء الكتم في قاعدة البيانات';
      toast.error(msg);
      showNotification(msg);
    }
  };

  // Toggle Verified Account Blue Check (Primary Owner Only)
  const handleToggleVerified = async (targetUser: User) => {
    if (!isPrimaryOwner) return;
    const cleanTargetId = String(targetUser?.id || '').trim();
    if (!cleanTargetId || cleanTargetId.includes('/')) {
      toast.error('معرف العضو غير صالح');
      return;
    }
    const isNowVerified = !targetUser.verified;
    const updates = { verified: isNowVerified };

    try {
      await adminUpdateUser(cleanTargetId, updates, {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorAvatar: currentUser.avatar,
        targetUserName: targetUser.name,
        actionType: 'verify_badge',
      });
      setUsersList((prev) => prev.map((u) => (u.id === cleanTargetId ? { ...u, ...updates } : u)));
      if (onUserModified) onUserModified({ id: cleanTargetId, ...updates });
      showNotification(
        isNowVerified ? `تم توثيق حساب ${targetUser.name} بشارة الزرقاء ✓` : `تم إلغاء توثيق حساب ${targetUser.name}`
      );
    } catch (err: any) {
      const msg = err?.message || 'تعذر حفظ شارة التوثيق في قاعدة البيانات';
      toast.error(msg);
      showNotification(msg);
    }
  };

  // Backup Create / Restore Handlers (Primary Owner Only)
  const handleCreateBackupNow = async () => {
    if (!isPrimaryOwner || isCreatingBackup) return;
    setIsCreatingBackup(true);
    try {
      const snap = await createDailyBackupSnapshot(currentUser.id, usersList);
      if (snap) {
        showNotification(`تم إنشاء النسخة الاحتياطية بنجاح (${snap.usersCount} عضو • ${snap.roomsCount} غرفة) 💾`);
      } else {
        showNotification('تعذر إنشاء النسخة الاحتياطية حالياً.');
      }
    } finally {
      setIsCreatingBackup(false);
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!isPrimaryOwner || !confirmRestoreSnapshot || isRestoringBackup) return;
    setIsRestoringBackup(true);
    try {
      const ok = await restoreDailyBackupSnapshot(confirmRestoreSnapshot);
      if (ok) {
        showNotification(`تمت استعادة النسخة الاحتياطية (${confirmRestoreSnapshot.id}) بنجاح ✅`);
      } else {
        showNotification('حدث خطأ أثناء استعادة النسخة الاحتياطية.');
      }
    } finally {
      setIsRestoringBackup(false);
      setConfirmRestoreSnapshot(null);
    }
  };

  // Adjust Coins (Add / Deduct / Set via Atomic Firestore Transaction + Log)
  const handleAdjustCoins = async (
    targetUser: User,
    amount: number,
    mode: 'add' | 'deduct' | 'set',
    note: string = ''
  ) => {
    if (!isPrimaryOwner) {
      toast.error('إدارة أرصدة الكوينز متاحة للمالك الأساسي فقط');
      return;
    }
    if (!Number.isFinite(amount) || amount < 0) {
      toast.error('قيمة الكوينز غير صحيحة');
      return;
    }
    try {
      const res = await adminAdjustUserCoins(targetUser.id, amount, mode, currentUser.name, note, currentUser.id);
      if (!res.success) throw new Error('لم يتم حفظ رصيد الكوينز في قاعدة البيانات');
      const nextCoins = res.newCoins;
      const updates = { coins: nextCoins };
      setUsersList((prev) => prev.map((u) => (u.id === targetUser.id ? { ...u, ...updates } : u)));
      if (onUserModified) onUserModified({ id: targetUser.id, ...updates });
      showNotification(
        mode === 'add'
          ? `تمت إضافة +${amount.toLocaleString()} كوينز إلى حساب ${targetUser.name} 🪙`
          : mode === 'deduct'
          ? `تم خصم -${amount.toLocaleString()} كوينز من حساب ${targetUser.name} 🪙`
          : `تم تعديل رصيد ${targetUser.name} إلى ${nextCoins.toLocaleString()} كوينز 🪙`
      );
    } catch (err: any) {
      const message = err?.message || 'تعذر حفظ الكوينز. لم يتم تغيير الرصيد.';
      toast.error(message);
      showNotification(message);
    }
  };

  const handleAddCoins = async (targetUser: User, amount: number) => {
    await handleAdjustCoins(targetUser, amount, 'add', 'منحة إدارية سريعة');
  };

  // Award Badge
  const handleAddBadge = async (targetUser: User, badgeTitle: string) => {
    const existing = targetUser.badges || [];
    if (existing.includes(badgeTitle)) {
      showNotification(`العضو يمتلك شارة "${badgeTitle}" بالفعل!`);
      return;
    }
    const updates = { badges: [...existing, badgeTitle] };

    await adminUpdateUser(targetUser.id, updates, {
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorAvatar: currentUser.avatar,
      targetUserName: targetUser.name,
      actionType: 'award_badge',
      reason: badgeTitle,
    });
    setUsersList((prev) => prev.map((u) => (u.id === targetUser.id ? { ...u, ...updates } : u)));
    if (onUserModified) onUserModified({ id: targetUser.id, ...updates });
    showNotification(`تم منح شارة "${badgeTitle}" لـ ${targetUser.name} بنجاح! 🎖️`);
  };

  // Broadcast Announcement to ALL online users & BOTH Egypt Room 1 & Egypt Room 2 (pinned + notification + sound)
  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const txt = broadcastText.trim();
    if (!txt) return;

    await broadcastOwnerAnnouncement({
      actor: currentUser,
      message: txt,
      onlineUserIds: usersList.filter((u) => u.isOnline || isUserTrulyOnline(u)).map((u) => u.id),
    });

    setBroadcastText('');
    showNotification('تم بث الإعلان الإداري العام لجميع المتصلين والغرف الرئيسية فوراً! 📢');
  };

  // God Mode Room Purge
  const handlePurgeRoom = async (roomId: string, label: string) => {
    await purgeRoomMessages(roomId);
    showNotification(`تم تفريغ وتنظيف جميع رسائل "${label}" بنجاح 🧹`);
  };

  // Handle User Report Actions
  const handleReportBan = async (r: UserReport) => {
    await adminUpdateUser(
      r.reportedUserId,
      { isBanned: true, banReason: r.reason || 'اعتماد بلاغ إداري' },
      {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorAvatar: currentUser.avatar,
        targetUserName: r.reportedUserName,
        actionType: 'ban_user',
        reason: r.reason || 'اعتماد بلاغ إداري',
      }
    );
    await resolveUserReportStatus(r.id, 'reviewed');
    setUsersList((prev) =>
      prev.map((u) => (u.id === r.reportedUserId ? { ...u, isBanned: true } : u))
    );
    if (onUserModified) onUserModified({ id: r.reportedUserId, isBanned: true });
    showNotification(`تم حظر "${r.reportedUserName}" واعتماد البلاغ ✅`);
  };

  const handleReportMute = async (r: UserReport) => {
    await adminUpdateUser(
      r.reportedUserId,
      { isMuted: true },
      {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorAvatar: currentUser.avatar,
        targetUserName: r.reportedUserName,
        actionType: 'mute_user',
        reason: r.reason || 'كتم بناءً على بلاغ',
      }
    );
    await resolveUserReportStatus(r.id, 'reviewed');
    setUsersList((prev) =>
      prev.map((u) => (u.id === r.reportedUserId ? { ...u, isMuted: true } : u))
    );
    if (onUserModified) onUserModified({ id: r.reportedUserId, isMuted: true });
    showNotification(`تم كتم "${r.reportedUserName}" ومراجعة البلاغ 🔇`);
  };

  const handleReportWarn = async (r: UserReport) => {
    const target = usersList.find((u) => u.id === r.reportedUserId);
    const nextWarnings = (Number(target?.warningsCount) || 0) + 1;
    const shouldMute10Min = nextWarnings >= 3;
    const mutedUntil = shouldMute10Min ? Date.now() + 10 * 60 * 1000 : target?.mutedUntil || null;
    const updates: Partial<User> = {
      warningsCount: nextWarnings,
      ...(shouldMute10Min ? { isMuted: true, mutedUntil, muteReason: 'تجاوز 3 تحذيرات' } : {}),
    };
    await adminUpdateUser(r.reportedUserId, updates, {
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorAvatar: currentUser.avatar,
      targetUserName: r.reportedUserName,
      actionType: 'warning',
      reason: r.reason || `تحذير #${nextWarnings}`,
    });
    await resolveUserReportStatus(r.id, 'reviewed');
    setUsersList((prev) =>
      prev.map((u) => (u.id === r.reportedUserId ? { ...u, ...updates } : u))
    );
    if (onUserModified) onUserModified({ id: r.reportedUserId, ...updates });
    showNotification(
      shouldMute10Min
        ? `تحذير #${nextWarnings} لـ "${r.reportedUserName}" — تم كتمه 10 دقائق تلقائياً 🔇`
        : `تم تسجيل تحذير #${nextWarnings} ضد "${r.reportedUserName}" ⚠️`
    );
  };

  const handleTimedMute = async (targetUser: User, minutes: number) => {
    if (minutes <= 0) {
      const updates: Partial<User> = { isMuted: false, mutedUntil: null, muteReason: '' };
      await adminUpdateUser(targetUser.id, updates, {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorAvatar: currentUser.avatar,
        targetUserName: targetUser.name,
        actionType: 'unmute_user',
        reason: 'إلغاء الكتم من الإدارة',
      });
      setUsersList((prev) => prev.map((u) => (u.id === targetUser.id ? { ...u, ...updates } : u)));
      if (onUserModified) onUserModified({ id: targetUser.id, ...updates });
      showNotification(`تم فك الكتم عن ${targetUser.name} 🔊`);
      return;
    }
    const mutedUntil = Date.now() + minutes * 60 * 1000;
    const updates: Partial<User> = {
      isMuted: true,
      mutedUntil,
      muteReason: `كتم إداري (${minutes} دقيقة)`,
    };
    await adminUpdateUser(targetUser.id, updates, {
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorAvatar: currentUser.avatar,
      targetUserName: targetUser.name,
      actionType: 'mute_user',
      reason: `كتم إداري (${minutes} دقيقة)`,
    });
    setUsersList((prev) => prev.map((u) => (u.id === targetUser.id ? { ...u, ...updates } : u)));
    if (onUserModified) onUserModified({ id: targetUser.id, ...updates });
    showNotification(`تم كتم ${targetUser.name} لمدة ${minutes >= 60 ? 'ساعة' : `${minutes} دقيقة`} 🔇`);
  };

  const handleResolveReport = async (reportId: string, status: 'reviewed' | 'dismissed') => {
    await resolveUserReportStatus(reportId, status);
    showNotification(status === 'reviewed' ? 'تم تحديد البلاغ كمُراجع ✅' : 'تم تجاهل البلاغ');
  };

  const pendingReportsCount = useMemo(
    () =>
      hasLoadedReportsTab
        ? userReports.filter((r) => r.status === 'pending').length
        : (pendingReportsCountExternal ?? 0),
    [hasLoadedReportsTab, userReports, pendingReportsCountExternal]
  );
  const pendingPaymentsCount = useMemo(
    () =>
      hasLoadedPaymentsTab
        ? pendingPayments.filter((p) => p.status === 'pending').length
        : (pendingPaymentsCountExternal ?? 0),
    [hasLoadedPaymentsTab, pendingPayments, pendingPaymentsCountExternal]
  );
  const nowServerMs = getServerNowMs();

  const isPrivilegedAccount = useCallback(
    (u: User): boolean => {
      if (!u || !u.id) return false;
      const isGuestRec =
        u.role === 'guest' ||
        Boolean(u.isGuest) ||
        u.authProvider === 'guest' ||
        String(u.id).startsWith('guest_');
      if (isGuestRec) return false;
      const userEmail = String((u as any).email || '').toLowerCase().trim();
      let effectiveRole: string | undefined =
        userEmail === PRIMARY_OWNER_EMAIL.toLowerCase().trim()
          ? 'owner'
          : (u.role as string) === 'super_admin'
          ? 'admin'
          : u.role;
      const exp = Number((u as any).vipExpiresAt || (u as any).vipActiveUntil || 0);
      if (String(effectiveRole || '').startsWith('vip_') && exp > 0 && exp <= nowServerMs) {
        effectiveRole = 'member';
      }
      return isPaidMembershipRole(effectiveRole);
    },
    [nowServerMs]
  );

  const onlineMembersCount = useMemo(() => {
    if (Array.isArray(onlineUsersList)) {
      const onlineIds = new Set(onlineUsersList.filter((u) => u?.id).map((u) => u.id));
      return usersList.filter((u) => onlineIds.has(u.id)).length;
    }
    return usersList.filter((u) => isUserTrulyOnline(u, nowServerMs)).length;
  }, [usersList, onlineUsersList, nowServerMs]);

  const privilegedMembersCount = useMemo(
    () => usersList.filter((u) => isPrivilegedAccount(u)).length,
    [usersList, isPrivilegedAccount]
  );
  const restrictedMembersCount = useMemo(
    () => usersList.filter((u) => isMemberBannedNow(u) || Boolean(u.isMuted)).length,
    [usersList]
  );

  const unifiedOnlineCount = useMemo(
    () => (typeof onlineUsersCount === 'number' ? onlineUsersCount : onlineMembersCount),
    [onlineUsersCount, onlineMembersCount]
  );
  const unifiedTotalUsersCount = useMemo(
    () => Math.max(usersList.length, cumulativeVisitorsCount ?? 0),
    [usersList.length, cumulativeVisitorsCount]
  );
  const unifiedUpgradedMembersCount = useMemo(() => {
    if (usersList.length > 0 && usersList.length >= (cumulativeVisitorsCount ?? 0)) {
      return privilegedMembersCount;
    }
    return Math.max(
      0,
      typeof registeredUsersCount === 'number' ? registeredUsersCount : privilegedMembersCount
    );
  }, [usersList.length, cumulativeVisitorsCount, privilegedMembersCount, registeredUsersCount]);

  const openSectionModal = useCallback((tab: AdminPanelTab) => {
    setActiveTab(tab);
    setSectionModalTab(tab);
  }, []);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return usersList
      .filter((u) => {
        if (userFilter === 'online' && !isUserTrulyOnline(u, nowServerMs)) return false;
        if (userFilter === 'privileged' && !isPrivilegedAccount(u)) return false;
        if (userFilter === 'restricted' && !isMemberBannedNow(u) && !u.isMuted) return false;
        if (!q) return true;
        return (
          u.name?.toLowerCase().includes(q) ||
          u.username?.toLowerCase().includes(q) ||
          u.id?.toLowerCase().includes(q) ||
          u.role?.toLowerCase().includes(q) ||
          u.vipBadge?.toLowerCase().includes(q) ||
          u.bio?.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aOnline = isUserTrulyOnline(a, nowServerMs) ? 1 : 0;
        const bOnline = isUserTrulyOnline(b, nowServerMs) ? 1 : 0;
        if (aOnline !== bOnline) return bOnline - aOnline;
        return (b.coins || 0) - (a.coins || 0);
      });
  }, [usersList, userFilter, searchQuery, nowServerMs, isPrivilegedAccount]);

  const selectedMember = useMemo(
    () => (selectedMemberId ? usersList.find((u) => u.id === selectedMemberId) || null : null),
    [selectedMemberId, usersList]
  );

  const sectionMeta = useMemo(() => {
    const map: Record<
      AdminPanelTab,
      {
        title: string;
        subtitle: string;
        headerGradient: string;
        badgeText?: string;
        icon: React.ReactNode;
      }
    > = {
      users: {
        title: 'كل الأعضاء وإدارة الحسابات',
        subtitle: 'البحث الفوري، تصفية المتصلين والرتب، وترقية أو إدارة أي حساب',
        headerGradient: 'from-indigo-50 via-white to-sky-50 border-indigo-200 text-indigo-950',
        badgeText: `${unifiedTotalUsersCount.toLocaleString()} حساب`,
        icon: <Users className="w-5 h-5 text-indigo-600" />,
      },
      user_reports: {
        title: 'البلاغات الواردة من الأعضاء',
        subtitle: 'مراجعة الشكاوى واتخاذ قرار التحذير أو الكتم أو الحظر الفوري',
        headerGradient: 'from-rose-50 via-white to-orange-50 border-rose-200 text-rose-950',
        badgeText: pendingReportsCount > 0 ? `${pendingReportsCount} معلق` : `${userReports.length} سجل`,
        icon: <Flag className="w-5 h-5 text-rose-600" />,
      },
      payments: {
        title: 'شحنات InstaPay والمحافظ',
        subtitle: 'مراجعة إيصالات التحويل واعتماد الكوينز وترقيات VIP يدوياً',
        headerGradient: 'from-amber-50 via-white to-yellow-50 border-amber-200 text-amber-950',
        badgeText: pendingPaymentsCount > 0 ? `${pendingPaymentsCount} معلق` : `${pendingPayments.length} طلب`,
        icon: <Coins className="w-5 h-5 text-amber-600" />,
      },
      bad_words: {
        title: 'فلترة الكلمات والرقابة الآلية',
        subtitle: 'إدارة قائمة الكلمات المحظورة وحماية غرف الدردشة تلقائياً',
        headerGradient: 'from-rose-50 via-white to-pink-50 border-rose-200 text-rose-950',
        icon: <ShieldAlert className="w-5 h-5 text-rose-600" />,
      },
      reports: {
        title: 'تقرير النشاط والإحصائيات الموحدة',
        subtitle: 'توزيع الرتب، الأعضاء الموثقين، ونشاط المتواجدين في الوقت الحقيقي',
        headerGradient: 'from-cyan-50 via-white to-sky-50 border-cyan-200 text-cyan-950',
        badgeText: `${unifiedOnlineCount} متصل`,
        icon: <TrendingUp className="w-5 h-5 text-cyan-600" />,
      },
      secret_pms: {
        title: 'الفاحص السري للمحادثات الخاصة',
        subtitle: 'عرض المحادثات الخاصة بصمت للمالك الأساسي دون إرسال إشعار قراءة',
        headerGradient: 'from-slate-900 via-slate-800 to-slate-900 border-slate-700 text-amber-300',
        badgeText: `${secretThreads.length} محادثة`,
        icon: <EyeOff className="w-5 h-5 text-amber-400" />,
      },
      backups: {
        title: 'النسخ الاحتياطي واستعادة البيانات',
        subtitle: 'إنشاء لقطات أمان فورية واستعادة بيانات الأعضاء والغرف والمنشورات',
        headerGradient: 'from-emerald-50 via-white to-teal-50 border-emerald-200 text-emerald-950',
        badgeText: `${backupsList.length} نسخة`,
        icon: <HardDrive className="w-5 h-5 text-emerald-600" />,
      },
      trials_referrals: {
        title: 'سجلات التجارب المجانية والإحالات',
        subtitle: 'متابعة استخدام الميزات المجانية لأول مرة ودعوات الأصدقاء وعمولات الهدايا',
        headerGradient: 'from-purple-50 via-white to-fuchsia-50 border-purple-200 text-purple-950',
        icon: <Gift className="w-5 h-5 text-purple-600" />,
      },
    };
    return map;
  }, [
    unifiedTotalUsersCount,
    pendingReportsCount,
    userReports.length,
    pendingPaymentsCount,
    pendingPayments.length,
    unifiedOnlineCount,
    secretThreads.length,
    backupsList.length,
  ]);

  const renderUsersDirectorySection = () => (
    <div className="space-y-3">
      {/* Search Bar + Filter Pills */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-4 h-4 absolute right-3.5 top-3 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث عن عضو بالاسم أو المعرف أو الرتبة..."
            className="w-full bg-white border border-slate-200 rounded-xl pr-10 pl-4 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-400"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setUserFilter('all')}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl border transition cursor-pointer ${
              userFilter === 'all'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            الكل ({unifiedTotalUsersCount.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => setUserFilter('online')}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl border transition cursor-pointer ${
              userFilter === 'online'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
            }`}
          >
            🟢 متصلون الآن ({unifiedOnlineCount.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => setUserFilter('privileged')}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl border transition cursor-pointer ${
              userFilter === 'privileged'
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50'
            }`}
          >
            👑 الإدارة و VIP ({privilegedMembersCount.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => setUserFilter('restricted')}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl border transition cursor-pointer ${
              userFilter === 'restricted'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
            }`}
          >
            🚫 محظورون / مكتومون ({restrictedMembersCount.toLocaleString()})
          </button>
        </div>
      </div>

      {/* Users List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs text-slate-600 font-bold px-1">
          <span>نتائج القائمة ({filteredUsers.length.toLocaleString()}):</span>
          <span className="text-[11px] text-emerald-700 font-bold">
            تحديث لحظي موحد عبر Firestore + RTDB
          </span>
        </div>

        {filteredUsers.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-xs bg-white rounded-2xl border border-slate-200">
            لا توجد نتائج مطابقة لبحثك
          </div>
        ) : (
          filteredUsers.map((user) => (
            <AdminUserRow
              key={user.id}
              user={user}
              nowServerMs={nowServerMs}
              isPrimaryOwner={isPrimaryOwner}
              onOpenControl={openMemberControlModal}
              onSetRole={handleSetRole}
              onAddCoins={handleAddCoins}
              onToggleVerified={handleToggleVerified}
              onToggleMute={handleToggleMute}
              onToggleBan={handleToggleBan}
            />
          ))
        )}
      </div>
    </div>
  );

  const renderSectionContent = (targetTab: AdminPanelTab) => {
    if (targetTab === 'user_reports') {
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                <Flag className="w-4 h-4 text-rose-600" />
                <span>بلاغات المخالفات الواردة من الأعضاء ({userReports.length})</span>
              </h4>
              <p className="text-[11px] text-slate-600">
                متابعة فورية لشكاوى الإساءة وانتحال الشخصية لاتخاذ قرار الحظر أو الكتم
              </p>
            </div>
          </div>

          {userReports.length === 0 ? (
            <div className="text-center py-12 bg-white border border-slate-200 rounded-2xl text-slate-500 space-y-2">
              <ShieldCheck className="w-9 h-9 mx-auto text-emerald-500" />
              <p className="text-xs font-black text-slate-800">لا توجد بلاغات معلقة حالياً 🎉</p>
              <p className="text-[11px] text-slate-500">المجتمع يسوده الهدوء والاحترام المتبادل</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {userReports.map((r) => {
                const isPending = r.status === 'pending';
                return (
                  <div
                    key={r.id}
                    className={`p-3.5 rounded-2xl border bg-white shadow-xs transition-all ${
                      isPending ? 'border-rose-300 ring-1 ring-rose-100' : 'border-slate-200 opacity-75'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                              isPending
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : r.status === 'reviewed'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {isPending ? '🔴 بلاغ جديد' : r.status === 'reviewed' ? '✅ تمت المعالجة' : 'تم التجاهل'}
                          </span>
                          <span className="text-xs font-black text-slate-900">
                            ضد: <span className="text-rose-700">{r.reportedUserName}</span>
                          </span>
                          <span className="text-[11px] text-slate-500">
                            بواسطة: <strong className="text-slate-700">{r.reporterName}</strong>
                          </span>
                        </div>

                        <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 inline-block px-2.5 py-0.5 rounded-lg">
                          السبب: {r.reason}
                        </p>

                        {r.details && (
                          <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 p-2 rounded-xl">
                            "{r.details}"
                          </p>
                        )}

                        <p className="text-[10px] text-slate-400 font-mono">
                          {formatArabicDateTime(r.timestamp)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {r.contextType && (
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-bold">
                            المصدر: {r.contextType === 'room' ? 'غرفة عامة' : r.contextType === 'dm' ? 'خاص' : r.contextType === 'forum' ? 'منتدى' : 'ملف'}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleReportWarn(r)}
                          className="px-2.5 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-white font-black text-[11px] flex items-center gap-1 shadow-sm active:scale-95 cursor-pointer"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>تحذير</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReportBan(r)}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-[11px] flex items-center gap-1 shadow-sm active:scale-95 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>حظر فوري</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReportMute(r)}
                          className="px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-white font-black text-[11px] flex items-center gap-1 shadow-sm active:scale-95 cursor-pointer"
                        >
                          <VolumeX className="w-3.5 h-3.5" />
                          <span>كتم</span>
                        </button>
                        {isPending && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleResolveReport(r.id, 'reviewed')}
                              className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-bold text-[11px] cursor-pointer"
                            >
                              تمت المراجعة ✓
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResolveReport(r.id, 'dismissed')}
                              className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
                            >
                              تجاهل
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (targetTab === 'payments') {
      return (
        <div className="space-y-3">
          <div>
            <h4 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
              <span>طلبات التحويلات المسجلة (InstaPay + المحفظة)</span>
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            </h4>
            <p className="text-[11px] text-slate-600">
              مراجعة التحويلات المسجلة عبر InstaPay أو المحفظة الإلكترونية الرسمية واعتماد الكوينز والرتب يدوياً
            </p>
          </div>

          {pendingPayments.length === 0 ? (
            <div className="text-center py-10 bg-white border border-slate-200 rounded-2xl text-slate-500 space-y-2">
              <Coins className="w-8 h-8 mx-auto text-slate-400" />
              <p className="text-xs font-bold text-slate-700">لا توجد طلبات شحن مسجلة حالياً</p>
              <p className="text-[11px] text-slate-500">
                عند قيام أي عضو بتسجيل تحويل إنستاباي ستظهر بياناته هنا فورياً
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingPayments.map((order) => {
                const targetUser = usersList.find((u) => u.id === order.userId);
                const isPending = order.status === 'pending';
                const vipBonus = order.vipTierId
                  ? VIP_TIERS.find((t) => t.id === order.vipTierId)?.coinsBonus || 0
                  : 0;
                const coinsCalculated =
                  order.type === 'vip'
                    ? (typeof order.coins === 'number' ? order.coins : vipBonus)
                    : (order.coins ||
                      (order.amount === 50
                        ? 1000
                        : order.amount === 200
                        ? 5000
                        : order.amount === 350
                        ? 10000
                        : order.amount === 800
                        ? 25000
                        : Math.round(order.amount * 25)));

                return (
                  <div
                    key={order.id}
                    className={`p-3.5 rounded-2xl border bg-white transition-all ${
                      isPending
                        ? 'border-amber-300 shadow-sm'
                        : order.status === 'approved'
                        ? 'border-emerald-200 opacity-80'
                        : 'border-rose-200 opacity-70'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-black text-amber-800 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
                            {order.amount} ج.م EGP
                          </span>
                          {order.type === 'vip' ? (
                            <span className="text-xs font-black text-purple-800 bg-purple-50 px-2 py-0.5 rounded-lg border border-purple-200">
                              👑 ترقية {order.itemName || order.vipTierId}
                            </span>
                          ) : (
                            <span className="text-xs font-black text-slate-900">
                              🪙 +{coinsCalculated.toLocaleString()} كوينز
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              isPending
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : order.status === 'approved'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {isPending
                              ? '⏳ قيد المراجعة المعلقة'
                              : order.status === 'approved'
                              ? '✅ تم الاعتماد والتنفيذ'
                              : '❌ مرفوض'}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-700">
                          <span className="text-slate-500">العضو: </span>
                          <span className="font-bold text-slate-900">
                            {order.userName || targetUser?.name || order.userId}
                          </span>
                          <span className="text-slate-400 mr-2 font-mono text-[10px]">({order.userId})</span>
                        </p>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                          {order.senderAccountOrPhone && (
                            <span className="font-bold text-slate-800">
                              📱 المحفظة/الحساب: <span className="font-mono text-indigo-700">{maskPhone(order.senderAccountOrPhone)}</span>
                            </span>
                          )}
                          {order.transactionRef && (
                            <span className="font-bold text-slate-800">
                              • 🔖 المرجع: <span className="font-mono text-emerald-700">{order.transactionRef}</span>
                            </span>
                          )}
                          {order.durationDays && order.type === 'vip' && (
                            <span className="font-bold text-purple-700">
                              • ⏱️ {order.durationDays} يوم
                            </span>
                          )}
                          {order.senderName && (
                            <span className="font-bold text-slate-800">
                              • 👤 اسم المحوّل: <span className="text-slate-900">{order.senderName}</span>
                            </span>
                          )}
                        </div>

                        {order.screenshotUrl && (
                          <div className="flex items-center gap-2.5 pt-1">
                            <button
                              type="button"
                              onClick={() => setReceiptPreviewOrder(order)}
                              className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[11px] font-black cursor-pointer transition"
                            >
                              <img
                                src={order.screenshotUrl}
                                alt="إيصال التحويل"
                                className="w-8 h-8 rounded-lg object-cover border border-indigo-300"
                              />
                              <ImageIcon className="w-3.5 h-3.5" />
                              <span>معاينة صورة الإيصال 🔍</span>
                            </button>
                          </div>
                        )}

                        <p className="text-[11px] text-slate-600 font-medium">
                          <span className="text-slate-500">التفاصيل: </span>
                          {order.note || 'تحويل مالي'}
                        </p>

                        <div className="text-[10px] text-slate-400 font-mono">
                          {formatArabicDateTime(order.timestamp)}
                        </div>
                      </div>

                      {isPending && (
                        <div className="flex items-center gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200">
                          <button
                            onClick={() => handleApprovePayment(order)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-1 shadow active:scale-95 transition-all cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{order.type === 'vip' ? 'اعتماد الترقية 👑' : 'موافقة وإيداع الكوينز'}</span>
                          </button>

                          <button
                            onClick={() => handleRejectPayment(order.id)}
                            className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold transition-all active:scale-95 cursor-pointer"
                          >
                            <span>رفض</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (targetTab === 'bad_words') {
      return <AdminBadWordsManager />;
    }

    if (targetTab === 'reports') {
      return (
        <ActivityReport
          allUsers={usersList}
          registeredUsersCount={unifiedUpgradedMembersCount}
          totalAccountsCount={unifiedTotalUsersCount}
          onlineUsersCount={unifiedOnlineCount}
        />
      );
    }

    if (targetTab === 'secret_pms' && isPrimaryOwner) {
      return (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 h-[58vh] min-h-[380px]">
          <div className="md:col-span-5 bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden">
            <div className="px-3 py-2.5 border-b border-slate-200 bg-slate-900 text-amber-300 flex items-center justify-between text-xs font-black">
              <span className="flex items-center gap-1.5">
                <MessageSquareLock className="w-4 h-4" />
                المحادثات الخاصة ({secretThreads.length})
              </span>
              <span className="text-[9px] text-slate-300">قراءة صامتة 🔒</span>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {secretThreads.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  لا توجد محادثات خاصة مسجلة حالياً
                </div>
              ) : (
                secretThreads.map((t) => {
                  const participantNames = (t.participants || []).map((pid) => {
                    const found = usersList.find((u) => u.id === pid);
                    return found?.name || pid;
                  });
                  const titleLabel = participantNames.length > 0 ? participantNames.join(' ↔ ') : t.chatId;
                  return (
                    <button
                      key={t.chatId}
                      type="button"
                      onClick={() => handleSelectSecretThread(t)}
                      className={`w-full p-3 text-right hover:bg-slate-50 transition-colors flex flex-col gap-1 cursor-pointer ${
                        selectedThread?.chatId === t.chatId ? 'bg-amber-50/70' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-900 truncate">
                          {titleLabel}
                        </span>
                        {t.lastTimestamp ? (
                          <span className="text-[10px] text-slate-400 font-mono shrink-0">
                            {formatArabicTime(t.lastTimestamp)}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[11px] text-slate-600 truncate">
                        {t.lastSenderName ? `${t.lastSenderName}: ` : ''}
                        {t.lastMessage || 'لا توجد رسائل'}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="md:col-span-7 bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden">
            <div className="px-3 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 text-xs">
              <span className="font-black text-slate-900 truncate">
                {selectedThread
                  ? `مراقبة صامتة: ${
                      (selectedThread.participants || [])
                        .map((pid) => usersList.find((u) => u.id === pid)?.name || pid)
                        .join(' ↔ ') || selectedThread.chatId
                    }`
                  : 'اختر محادثة من القائمة لعرض سجلها بصمت'}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {selectedThread && (
                  <button
                    type="button"
                    onClick={() => handleOpenFullConversation()}
                    className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 text-[10px] font-black flex items-center gap-1 cursor-pointer transition-colors"
                    title="عرض المحادثة كاملة"
                  >
                    <Maximize2 className="w-3 h-3" />
                    <span>المحادثة كاملة</span>
                  </button>
                )}
                <span className="hidden sm:inline text-[10px] text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  بدون قراءة ✓
                </span>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-slate-50/40">
              {loadingSecretMsgs ? (
                <div className="h-full flex items-center justify-center text-slate-500 gap-2 text-xs font-bold">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري التحميل...</span>
                </div>
              ) : !selectedThread ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
                  <EyeOff className="w-8 h-8" />
                  <span>حصري للمالك الأساسي ({PRIMARY_OWNER_EMAIL})</span>
                </div>
              ) : secretMessages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-slate-400 text-xs">
                  لا توجد رسائل في هذه المحادثة بعد
                </div>
              ) : (
                secretMessages.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleOpenFullConversation(m.id)}
                    title="اضغط لعرض المحادثة كاملة والتركيز على هذه الرسالة"
                    className="w-full text-right p-2.5 rounded-xl bg-white hover:bg-amber-50/60 border border-slate-200 hover:border-amber-300 text-xs space-y-1 shadow-2xs transition-colors cursor-pointer block"
                  >
                    <div className="flex items-center justify-between text-[10px] text-slate-500 gap-2">
                      <span className="font-black text-indigo-700">{m.senderName || m.senderId}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded">
                          فتح السجل الكامل ↗
                        </span>
                        <span className="font-mono">
                          {formatArabicDateTime(m.timestamp)}
                        </span>
                      </div>
                    </div>
                    <p className="text-slate-900 font-medium break-words">
                      {m.content || m.text || (m.type === 'video' || m.mediaType === 'video' ? '🎥 مقطع فيديو' : m.type === 'image' ? '🖼️ صورة' : m.type === 'voice' ? '🎤 رسالة صوتية' : `[${m.type}]`)}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      );
    }

    if (targetTab === 'ai_bots' && isPrimaryOwner) {
      return (
        <div className="space-y-4">
          <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4">
            <h4 className="font-black text-violet-950">إدارة 10 مساعدين ذكيين</h4>
            <p className="text-xs text-violet-900 mt-1">يتحدثون في العام بردود مرتبطة بسياق الرسائل. يظهر في اسم الحساب أنه مساعد ذكي، دون تكرار التنبيه في كل رسالة. الخاص متوقف حالياً.</p>
          </div>
          <label className="flex items-center justify-between gap-3 rounded-xl bg-white border p-3">
            <span className="font-bold text-sm">تشغيل المساعدين في العام</span>
            <input type="checkbox" checked={aiBotsEnabled} onChange={(e) => setAiBotsEnabled(e.target.checked)} className="w-5 h-5 accent-violet-600" />
          </label>
          <label className="block rounded-xl bg-white border p-3">
            <span className="font-bold text-sm block mb-2">إيقاف تلقائي عند وصول الأعضاء الحقيقيين المتصلين إلى</span>
            <input type="number" min={1} max={500} value={aiBotsThreshold} onChange={(e) => setAiBotsThreshold(Math.max(1, Math.min(500, Number(e.target.value) || 50)))} className="w-full rounded-lg border p-2" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            {aiBotOptions.map(([id, name]) => (
              <label key={id} className="flex items-center justify-between gap-2 rounded-xl border bg-white p-3 text-sm font-bold">
                <span>{name}</span>
                <input type="checkbox" checked={aiBotsSelected.includes(id)} onChange={(e) => setAiBotsSelected((prev) => e.target.checked ? [...prev, id] : prev.filter((x) => x !== id))} className="w-5 h-5 accent-violet-600" />
              </label>
            ))}
          </div>
          <button type="button" onClick={saveAiBotsConfig} disabled={aiBotsSaving} className="w-full rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-50 text-white font-black py-3">
            {aiBotsSaving ? 'جارٍ الحفظ...' : 'حفظ إعدادات البوتات'}
          </button>
          <p className="text-[11px] text-slate-500">الحفظ يضبط إعدادات الخادم فقط. يلزم نشر Cloud Functions وتعيين سر GEMINI_API_KEY قبل بدء الردود الفعلية.</p>
        </div>
      );
    }

    if (targetTab === 'backups' && isPrimaryOwner) {
      return (
        <div className="space-y-3">
          <div className="p-4 bg-white border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div>
              <h4 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-emerald-600" />
                <span>نظام النسخ الاحتياطي التلقائي واليدوي</span>
              </h4>
              <p className="text-[11px] text-slate-600 mt-0.5">
                يتم حفظ لقطة يومية كاملة لحسابات الأعضاء والغرف وإعدادات المنصة في Firestore والملقم
              </p>
            </div>

            <button
              type="button"
              onClick={handleCreateBackupNow}
              disabled={isCreatingBackup}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition disabled:opacity-50 cursor-pointer"
            >
              {isCreatingBackup ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>جاري الحفظ...</span>
                </>
              ) : (
                <>
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>إنشاء نسخة احتياطية الآن 💾</span>
                </>
              )}
            </button>
          </div>

          {backupsList.length === 0 ? (
            <div className="text-center py-12 bg-white border border-slate-200 rounded-2xl text-slate-500 space-y-2">
              <HardDrive className="w-9 h-9 mx-auto text-slate-300" />
              <p className="text-xs font-black text-slate-700">لا توجد نسخ احتياطية مسجلة بعد</p>
              <p className="text-[11px] text-slate-500">اضغط على "إنشاء نسخة احتياطية الآن" لأخذ أول لقطة أمان</p>
            </div>
          ) : (
            <div className="space-y-2">
              {backupsList.map((snap) => (
                <div
                  key={snap.id}
                  className="p-3.5 rounded-2xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-3 shadow-2xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-slate-900 font-mono">{snap.id}</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                        متاح للاستعادة
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                      <span>📅 {formatArabicDateTime(snap.createdAt)}</span>
                      <span>👥 {snap.usersCount} عضو</span>
                      <span>🏛️ {snap.roomsCount} غرفة</span>
                      <span>📝 {snap.postsCount} منشور</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setConfirmRestoreSnapshot(snap)}
                    className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-xs font-black flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>استعادة</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (targetTab === 'trials_referrals' && isPrimaryOwner) {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-2xl bg-white border border-purple-200 shadow-2xs">
              <span className="text-[11px] font-bold text-purple-700 block">سجلات التجربة المجانية (أول مرة)</span>
              <span className="text-xl font-black text-slate-900 tabular-nums">{auditLedgers.freeTrials.length}</span>
            </div>
            <div className="p-3 rounded-2xl bg-white border border-indigo-200 shadow-2xs">
              <span className="text-[11px] font-bold text-indigo-700 block">الإحالات الناجحة (+200/+100)</span>
              <span className="text-xl font-black text-slate-900 tabular-nums">{auditLedgers.referrals.length}</span>
            </div>
            <div className="p-3 rounded-2xl bg-white border border-amber-200 shadow-2xs">
              <span className="text-[11px] font-bold text-amber-700 block">سجل المعاملات والهدايا (80%/20%)</span>
              <span className="text-xl font-black text-slate-900 tabular-nums">{auditLedgers.transactions.length}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2 shadow-2xs">
            <h5 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
              <Share2 className="w-4 h-4 text-indigo-600" />
              <span>سجل الإحالات والدعوات الأخيرة</span>
            </h5>
            {auditLedgers.referrals.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">لا توجد إحالات مسجلة بعد</p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {auditLedgers.referrals.map((refRow) => (
                  <div key={refRow.id} className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">
                      الداعي: <span className="font-mono text-indigo-700">{refRow.referrerId}</span> ← الصديق: <span className="font-mono text-emerald-700">{refRow.referredUserId}</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-black">
                      +{refRow.referrerReward || 200} / +{refRow.referredReward || 100} 🪙
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2 shadow-2xs">
            <h5 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
              <Gift className="w-4 h-4 text-purple-600" />
              <span>سجل التجارب المجانية المستخدمة ({auditLedgers.freeTrials.length})</span>
            </h5>
            {auditLedgers.freeTrials.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">لا توجد استخدامات مسجلة بعد</p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {auditLedgers.freeTrials.map((tr) => (
                  <div key={tr.id} className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-700 truncate max-w-[200px]">{tr.id}</span>
                    <span className="text-purple-700 font-bold">
                      الميزات المستخدمة: {Object.keys(tr.trials || {}).filter((k) => tr.trials?.[k]?.used).join(' • ') || '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2 shadow-2xs">
            <h5 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
              <Coins className="w-4 h-4 text-amber-600" />
              <span>سجل عمولات الهدايا (80% مستلم / 20% مالك) والترقيات</span>
            </h5>
            {auditLedgers.transactions.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">لا توجد معاملات مسجلة بعد</p>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {auditLedgers.transactions.map((tx) => (
                  <div key={tx.id} className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-black text-slate-900 block truncate">
                        {tx.type === 'gift_commission'
                          ? `🎁 ${tx.giftName} (${tx.senderName || tx.senderId} ← ${tx.recipientName || tx.recipientId || 'المجلس'})`
                          : tx.itemName || tx.type}
                      </span>
                      {tx.createdAt && (
                        <span className="text-[10px] text-slate-400 font-mono">{formatArabicDateTime(tx.createdAt)}</span>
                      )}
                    </div>
                    <span className="font-black text-amber-700 shrink-0 tabular-nums">
                      {tx.type === 'gift_commission'
                        ? `${tx.grossCost} 🪙 (مستلم ${tx.recipientShare} / مالك ${tx.ownerCut})`
                        : `${tx.coinsAmount || 0} 🪙`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    return renderUsersDirectorySection();
  };

  // Strict Security Gate (placed after all hooks to preserve React hook call order)
  return (
    <AnimatePresence>
      {isOpen && isAdminOrOwner && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-2 sm:p-4"
          dir="rtl"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-6xl bg-white border border-slate-200 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col h-[96dvh] max-h-[96dvh] sm:h-auto sm:max-h-[96dvh] text-slate-900"
          >
        {/* Header + Live Health Strip */}
        <div className="bg-slate-50 border-b border-slate-200 flex flex-col shrink-0">
          <div className="p-3.5 sm:p-4 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] border-b border-purple-200/80 dark:border-amber-400/25 text-[#2A1747] dark:text-amber-50 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-white/75 dark:bg-white/10 border border-purple-200/80 dark:border-amber-300/30 flex items-center justify-center text-purple-700 dark:text-amber-300 shadow-xs shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-black text-[#2A1747] dark:text-amber-100 truncate">
                    لوحة تحكم الإدارة والمالك
                  </h3>
                  {isPrimaryOwner && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 border border-amber-200 text-[10px] font-black shadow-2xs">
                      👑 المالك الحصري (God Mode)
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-purple-800/80 dark:text-amber-200/85 truncate font-semibold">
                  إدارة الأعضاء، مراجعة البلاغات الواردة، شحنات InstaPay، ومراقبة صحة النظام
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-full text-[#2A1747] dark:text-amber-50 bg-white/75 dark:bg-white/15 hover:bg-white dark:hover:bg-white/25 border border-purple-200/70 dark:border-white/15 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="px-3.5 sm:px-4 py-2">

          {/* Live Health Status Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-2xl bg-slate-50 border border-slate-200 text-[11px]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-black text-slate-700 flex items-center gap-1">
                <Activity className="w-3.5 h-3.5 text-indigo-600" />
                حالة النظام الحية (Real-time):
              </span>

              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold border ${
                  serverHealth.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : healthChecking
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                <Server className="w-3 h-3" />
                <span>
                  API:{' '}
                  {serverHealth.ok
                    ? `متصل (${serverHealth.latencyMs}ms)`
                    : healthChecking
                    ? 'جاري الفحص...'
                    : 'تعذر الاتصال • اضغط فحص'}
                </span>
              </span>

              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold border ${
                  dbHealth.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                <Database className="w-3 h-3" />
                <span>
                  Firestore:{' '}
                  {dbHealth.ok
                    ? `متصل مباشر • ${dbHealth.projectId} (${dbHealth.latencyMs}ms)`
                    : `مزامنة نشطة (${dbHealth.projectId})`}
                </span>
              </span>
            </div>

            <button
              type="button"
              onClick={runHealthChecks}
              disabled={healthChecking}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-[10px] active:scale-95 transition"
            >
              <RefreshCw className={`w-3 h-3 ${healthChecking ? 'animate-spin' : ''}`} />
              <span>فحص الآن</span>
            </button>
          </div>

          {/* Unified Platform Stats Strip (Exact Unified Counters From Single Authoritative Source) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-center justify-between gap-3">
              <span className="font-bold text-emerald-800 whitespace-nowrap">المتصلون الآن</span>
              <span className="font-black text-base tabular-nums text-emerald-700">
                {unifiedOnlineCount.toLocaleString()}
              </span>
            </div>
            <div className="px-3.5 py-2.5 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-950 flex items-center justify-between gap-3">
              <span className="font-bold text-indigo-800 whitespace-nowrap">إجمالي الأعضاء</span>
              <span className="font-black text-base tabular-nums text-indigo-700">
                {unifiedUpgradedMembersCount.toLocaleString()}
              </span>
            </div>
            <div className="px-3.5 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 flex items-center justify-between gap-3">
              <span className="font-bold text-amber-900 whitespace-nowrap">إجمالي الزوار</span>
              <span className="font-black text-base tabular-nums text-amber-700">
                {unifiedTotalUsersCount.toLocaleString()}
              </span>
            </div>
          </div>
          </div>
        </div>

        {/* Action Notice Banner */}
        {actionNotice && (
          <div className="bg-emerald-50 border-b border-emerald-200 text-emerald-800 px-4 py-2 text-xs font-black flex items-center justify-center gap-2 shrink-0">
            <Check className="w-4 h-4 text-emerald-600 stroke-[3]" />
            <span>{actionNotice}</span>
          </div>
        )}

        {/* Large Touch-Friendly Section Switcher Grid (grid-cols-2 on mobile, opens dedicated section modal) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 bg-slate-100 border-b border-slate-200 text-xs font-bold shrink-0">
          <button
            type="button"
            onClick={() => openSectionModal('users')}
            className={`min-h-[52px] px-3 py-2.5 rounded-2xl border transition-all flex items-center justify-between gap-2 text-right active:scale-[0.98] cursor-pointer shadow-2xs ${
              sectionModalTab === 'users'
                ? 'bg-indigo-600 text-white border-indigo-600 font-black'
                : 'bg-white hover:bg-indigo-50/70 text-slate-800 border-slate-200 font-black'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Users className={`w-4 h-4 shrink-0 ${sectionModalTab === 'users' ? 'text-white' : 'text-indigo-600'}`} />
              <span className="leading-tight">كل الأعضاء</span>
            </span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums shrink-0 ${
              sectionModalTab === 'users' ? 'bg-white/20 text-white' : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
            }`}>
              {unifiedTotalUsersCount.toLocaleString()}
            </span>
          </button>

          <button
            type="button"
            onClick={() => openSectionModal('user_reports')}
            className={`min-h-[52px] px-3 py-2.5 rounded-2xl border transition-all flex items-center justify-between gap-2 text-right active:scale-[0.98] cursor-pointer shadow-2xs ${
              sectionModalTab === 'user_reports'
                ? 'bg-rose-600 text-white border-rose-600 font-black'
                : 'bg-white hover:bg-rose-50/70 text-slate-800 border-slate-200 font-black'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Flag className={`w-4 h-4 shrink-0 ${sectionModalTab === 'user_reports' ? 'text-white' : 'text-rose-600'}`} />
              <span className="leading-tight">البلاغات الواردة</span>
            </span>
            {pendingReportsCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black animate-pulse tabular-nums shrink-0">
                {pendingReportsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openSectionModal('payments')}
            className={`min-h-[52px] px-3 py-2.5 rounded-2xl border transition-all flex items-center justify-between gap-2 text-right active:scale-[0.98] cursor-pointer shadow-2xs ${
              sectionModalTab === 'payments'
                ? 'bg-amber-600 text-white border-amber-600 font-black'
                : 'bg-white hover:bg-amber-50/70 text-slate-800 border-slate-200 font-black'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Coins className={`w-4 h-4 shrink-0 ${sectionModalTab === 'payments' ? 'text-white' : 'text-amber-600'}`} />
              <span className="leading-tight">شحنات InstaPay</span>
            </span>
            {pendingPaymentsCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black animate-pulse tabular-nums shrink-0">
                {pendingPaymentsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openSectionModal('bad_words')}
            className={`min-h-[52px] px-3 py-2.5 rounded-2xl border transition-all flex items-center justify-between gap-2 text-right active:scale-[0.98] cursor-pointer shadow-2xs ${
              sectionModalTab === 'bad_words'
                ? 'bg-rose-700 text-white border-rose-700 font-black'
                : 'bg-white hover:bg-rose-50/70 text-slate-800 border-slate-200 font-black'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <ShieldAlert className={`w-4 h-4 shrink-0 ${sectionModalTab === 'bad_words' ? 'text-white' : 'text-rose-500'}`} />
              <span className="leading-tight">فلترة الكلمات</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => openSectionModal('reports')}
            className={`min-h-[52px] px-3 py-2.5 rounded-2xl border transition-all flex items-center justify-between gap-2 text-right active:scale-[0.98] cursor-pointer shadow-2xs ${
              sectionModalTab === 'reports'
                ? 'bg-cyan-700 text-white border-cyan-700 font-black'
                : 'bg-white hover:bg-cyan-50/70 text-slate-800 border-slate-200 font-black'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <TrendingUp className={`w-4 h-4 shrink-0 ${sectionModalTab === 'reports' ? 'text-white' : 'text-cyan-600'}`} />
              <span className="leading-tight">تقرير النشاط</span>
            </span>
          </button>

          {isPrimaryOwner && (
            <>
              <button
                type="button"
                onClick={() => openSectionModal('secret_pms')}
                className={`min-h-[52px] px-3 py-2.5 rounded-2xl border transition-all flex items-center justify-between gap-2 text-right active:scale-[0.98] cursor-pointer shadow-2xs ${
                  sectionModalTab === 'secret_pms'
                    ? 'bg-slate-900 text-amber-300 border-slate-900 font-black'
                    : 'bg-slate-900/95 hover:bg-slate-800 text-amber-300 border-slate-800 font-black'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <EyeOff className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="leading-tight">الفاحص السري للخاص</span>
                </span>
              </button>

              {isPrimaryOwner && (
                <button
                  type="button"
                  onClick={() => openSectionModal('ai_bots')}
                  className={`min-h-[52px] px-3 py-2.5 rounded-2xl border transition-all flex items-center justify-between gap-2 text-right active:scale-[0.98] cursor-pointer shadow-2xs ${sectionModalTab === 'ai_bots' ? 'bg-violet-700 text-white border-violet-700 font-black' : 'bg-white hover:bg-violet-50 text-slate-800 border-slate-200 font-black'}`}
                >
                  <span className="flex items-center gap-2"><Radio className="w-4 h-4 text-violet-600" /><span>البوتات الذكية</span></span>
                </button>
              )}
              <button
                type="button"
                onClick={() => openSectionModal('backups')}
                className={`min-h-[52px] px-3 py-2.5 rounded-2xl border transition-all flex items-center justify-between gap-2 text-right active:scale-[0.98] cursor-pointer shadow-2xs ${
                  sectionModalTab === 'backups'
                    ? 'bg-emerald-700 text-white border-emerald-700 font-black'
                    : 'bg-white hover:bg-emerald-50/70 text-slate-800 border-slate-200 font-black'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <HardDrive className={`w-4 h-4 shrink-0 ${sectionModalTab === 'backups' ? 'text-white' : 'text-emerald-600'}`} />
                  <span className="leading-tight">النسخ الاحتياطي</span>
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums shrink-0 ${
                  sectionModalTab === 'backups' ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                }`}>
                  {backupsList.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => openSectionModal('trials_referrals')}
                className={`min-h-[52px] px-3 py-2.5 rounded-2xl border transition-all flex items-center justify-between gap-2 text-right active:scale-[0.98] cursor-pointer shadow-2xs ${
                  sectionModalTab === 'trials_referrals'
                    ? 'bg-purple-700 text-white border-purple-700 font-black'
                    : 'bg-white hover:bg-purple-50/70 text-slate-800 border-slate-200 font-black'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Gift className={`w-4 h-4 shrink-0 ${sectionModalTab === 'trials_referrals' ? 'text-white' : 'text-purple-600'}`} />
                  <span className="leading-tight">التجارب والإحالات</span>
                </span>
              </button>
            </>
          )}
        </div>

        {/* Main Content Layout: Quick Admin Tools + Unified Users Directory */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-4 bg-slate-50/50">
          {/* Quick Broadcast & Room Purge God Mode Controls */}
          <div className="bg-white border border-slate-200 p-3.5 rounded-2xl space-y-3 shadow-xs">
            <form onSubmit={handleSendBroadcast} className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-black text-amber-700">
                <Megaphone className="w-4 h-4 text-amber-600" />
                <span>إرسال تعميم إداري فوري لغرفتي مصر 1 ومصر 2:</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={broadcastText}
                  onChange={(e) => setBroadcastText(e.target.value)}
                  placeholder="اكتب رسالة الإعلان الإداري لتظهر لجميع الأعضاء لحظياً..."
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-indigo-400"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-white font-black text-xs rounded-xl shadow active:scale-95 transition-all shrink-0 cursor-pointer"
                >
                  بث الآن 📢
                </button>
              </div>
            </form>

            {isPrimaryOwner && (
              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-rose-700">
                    أدوات التنظيف الفوري للمالك (God Mode Purge):
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePurgeRoom('room_egypt', 'غرفة مصر 1')}
                      className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-black flex items-center gap-1 active:scale-95 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>تفريغ غرفة مصر 1 🧹</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePurgeRoom('room_egypt2', 'غرفة مصر 2')}
                      className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-black flex items-center gap-1 active:scale-95 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>تفريغ غرفة مصر 2 🧹</span>
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="text"
                    value={appUpdateMsg}
                    onChange={(e) => setAppUpdateMsg(e.target.value)}
                    placeholder="رسالة تحديث اختيارية (مثال: يتوفر تحديث جديد الآن مع ميزات رائعة)..."
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-400"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await pushAppUpdateNotice(currentUser.name, appUpdateMsg);
                      setAppUpdateMsg('');
                      showNotification('تم إرسال إشعار تحديث التطبيق لجميع المتواجدين الآن! 🚀');
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-[11px] font-black flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>إرسال إشعار تحديث للتطبيق 🚀</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const next = !remoteNotifsEnabled;
                      setRemoteNotifsEnabled(next);
                      await setRemoteUpdateNotificationsEnabled(next);
                      showNotification(
                        next
                          ? 'تم تفعيل شريط إشعارات التحديث للأعضاء 🔔'
                          : 'تم إيقاف شريط إشعارات التحديث للأعضاء 🔕'
                      );
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-black flex items-center justify-center gap-1 shrink-0 cursor-pointer transition ${
                      remoteNotifsEnabled
                        ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    <span>{remoteNotifsEnabled ? 'إيقاف إشعار التحديث 🔕' : 'تفعيل إشعار التحديث 🔔'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Global Animated Admin News Ticker Control (All Admins & Owner) */}
            <div className="pt-2.5 border-t border-slate-100 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-black text-indigo-800">
                  <Radio className="w-4 h-4 text-indigo-600" />
                  <span>شريط الأخبار المتحرك (أعلى الشاشة للجميع):</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTickerCategory('promotion');
                      setTickerText('🎉 تهانينا! تم ترقية [اسم العضو] إلى رتبة [الرتبة] في شات مصر 👑✨');
                    }}
                    className="px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[10px] font-black cursor-pointer"
                  >
                    قالب ترقية 👑
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTickerCategory('announcement');
                      setTickerText('📢 إعلان إداري: نرحب بجميع أعضاء وزوار شات مصر، نتمنى لكم وقتاً ممتعاً!');
                    }}
                    className="px-2 py-0.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-[10px] font-black cursor-pointer"
                  >
                    قالب إعلان 📢
                  </button>
                  {activeAdminTicker && (
                    <button
                      type="button"
                      onClick={async () => {
                        await stopAdminTicker();
                        setActiveAdminTicker(null);
                        showNotification('تم إيقاف شريط الأخبار المتحرك ⏹️');
                      }}
                      className="px-2.5 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[10px] font-black cursor-pointer"
                    >
                      إيقاف الشريط ⏹️
                    </button>
                  )}
                </div>
              </div>

              {activeAdminTicker && (
                <div className="px-2.5 py-1.5 rounded-xl bg-indigo-50/70 border border-indigo-200 text-[11px] font-bold text-indigo-900 flex items-center justify-between gap-2">
                  <span className="truncate">الشريط النشط حالياً: {activeAdminTicker.text}</span>
                  <span className="text-[10px] text-indigo-600 shrink-0">بواسطة {activeAdminTicker.senderName || 'الإدارة'}</span>
                </div>
              )}

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!tickerText.trim() || isPublishingTicker) return;
                  setIsPublishingTicker(true);
                  try {
                    const created = await publishAdminTicker({
                      text: tickerText.trim(),
                      category: tickerCategory,
                      senderName: currentUser.name,
                      durationMinutes: tickerDurationMin,
                    });
                    setActiveAdminTicker(created);
                    setTickerText('');
                    showNotification('تم نشر شريط الأخبار المتحرك لجميع المتواجدين ✨');
                  } finally {
                    setIsPublishingTicker(false);
                  }
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={tickerText}
                  onChange={(e) => setTickerText(e.target.value)}
                  placeholder="اكتب نص الخبر أو الترقية ليتحرك من اليسار لليمين أعلى التطبيق..."
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-400"
                />
                <div className="flex items-center gap-1.5 shrink-0">
                  <select
                    value={tickerCategory}
                    onChange={(e) => setTickerCategory(e.target.value as 'promotion' | 'announcement' | 'alert')}
                    aria-label="تصنيف الشريط"
                    className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 text-[11px] font-bold text-slate-800"
                  >
                    <option value="promotion">ترقية 👑</option>
                    <option value="announcement">إعلان 📢</option>
                    <option value="alert">تنبيه ⚠️</option>
                  </select>
                  <select
                    value={tickerDurationMin}
                    onChange={(e) => setTickerDurationMin(Number(e.target.value))}
                    aria-label="مدة الشريط"
                    className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 text-[11px] font-bold text-slate-800"
                  >
                    <option value={15}>15 دقيقة</option>
                    <option value={60}>ساعة واحدة</option>
                    <option value={360}>6 ساعات</option>
                    <option value={1440}>24 ساعة</option>
                    <option value={0}>دائم</option>
                  </select>
                  <button
                    type="submit"
                    disabled={!tickerText.trim() || isPublishingTicker}
                    className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 disabled:opacity-50 text-white text-[11px] font-black shadow-xs active:scale-95 transition cursor-pointer shrink-0"
                  >
                    نشر الشريط ✨
                  </button>
                </div>
              </form>
            </div>
          </div>

          {renderUsersDirectorySection()}
        </div>

        {/* Footer */}
        <div className="p-3 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 shrink-0">
          <span className="flex items-center gap-1.5 font-bold">
            <ShieldCheck className="w-4 h-4 text-amber-500" />
            <span>نظام الإدارة الفوري لـ شات مصر — تحكم كامل ولحظي</span>
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition-colors cursor-pointer"
          >
            إغلاق
          </button>
        </div>
          </motion.div>

        {/* Independent Section Modal (Opens directly when clicking any of the 8 admin section buttons) */}
        {sectionModalTab && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              setSectionModalTab(null);
            }}
            className="fixed inset-0 z-[210] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-2 sm:p-4"
            dir="rtl"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-6xl bg-white border border-slate-200 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col h-[96dvh] max-h-[96dvh] sm:h-auto sm:max-h-[96dvh] text-slate-900"
            >
              {/* Section Modal Header */}
              <div
                className={`px-3.5 sm:px-4 py-3 bg-gradient-to-l border-b flex items-center justify-between gap-2 shrink-0 ${sectionMeta[sectionModalTab].headerGradient}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                      sectionModalTab === 'secret_pms'
                        ? 'bg-slate-800 border-slate-700'
                        : 'bg-white border-slate-200 shadow-2xs'
                    }`}
                  >
                    {sectionMeta[sectionModalTab].icon}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm sm:text-base font-black truncate">
                        {sectionMeta[sectionModalTab].title}
                      </h4>
                      {sectionMeta[sectionModalTab].badgeText && (
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-black tabular-nums ${
                            sectionModalTab === 'secret_pms'
                              ? 'bg-amber-400/20 text-amber-300 border border-amber-400/30'
                              : 'bg-white/90 text-slate-800 border border-slate-200'
                          }`}
                        >
                          {sectionMeta[sectionModalTab].badgeText}
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-[11px] truncate font-semibold ${
                        sectionModalTab === 'secret_pms' ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {sectionMeta[sectionModalTab].subtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSectionModalTab(null)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-black flex items-center gap-1.5 transition cursor-pointer active:scale-95 ${
                      sectionModalTab === 'secret_pms'
                        ? 'bg-white/10 hover:bg-white/20 text-white border-white/20'
                        : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-200'
                    }`}
                  >
                    <ArrowRight className="w-4 h-4" />
                    <span className="hidden sm:inline">العودة للوحة الإدارة</span>
                    <span className="sm:hidden">رجوع</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSectionModalTab(null)}
                    aria-label="إغلاق القسم"
                    className={`p-2.5 rounded-full border transition cursor-pointer ${
                      sectionModalTab === 'secret_pms'
                        ? 'bg-white/10 hover:bg-white/20 text-white border-white/20'
                        : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Action Notice Banner inside Section Modal */}
              {actionNotice && (
                <div className="bg-emerald-50 border-b border-emerald-200 text-emerald-800 px-4 py-2 text-xs font-black flex items-center justify-center gap-2 shrink-0">
                  <Check className="w-4 h-4 text-emerald-600 stroke-[3]" />
                  <span>{actionNotice}</span>
                </div>
              )}

              {/* Scrollable Section Body */}
              <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-4 bg-slate-50/50">
                {renderSectionContent(sectionModalTab)}
              </div>

              {/* Section Modal Footer */}
              <div className="p-3 bg-white border-t border-slate-200 flex items-center justify-between gap-2 text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setSectionModalTab(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-black text-xs flex items-center gap-1.5 transition cursor-pointer active:scale-95"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>العودة للوحة الإدارة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSectionModalTab(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Full Member Control Modal (Sibling outside transformed motion card — zero overlap) */}
        {selectedMember && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              setSelectedMemberId(null);
            }}
            className="fixed inset-0 z-[225] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4"
            dir="rtl"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col h-[96dvh] max-h-[96dvh] sm:h-auto sm:max-h-[96dvh]"
            >
              <div className="px-4 py-3 bg-gradient-to-l from-indigo-50 via-white to-amber-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AvatarWithFrame user={selectedMember} size="sm" showOnlineDot />
                  <div className="min-w-0">
                    <h4 className="text-sm font-black text-slate-900 truncate flex items-center gap-1.5">
                      <span>تحكم إداري كامل: {selectedMember.name}</span>
                      <VerifiedBadge verified={selectedMember.verified} size="xs" />
                    </h4>
                    <p className="text-[10px] text-slate-500 font-mono truncate">
                      ID: {selectedMember.id} • الرصيد: {(selectedMember.coins || 0).toLocaleString()} 🪙
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMemberId(null)}
                  className="p-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50 text-right">
                {/* 1. Edit Profile & Settings */}
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                      <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
                      <span>تعديل البيانات والإعدادات</span>
                    </span>
                    {isPrimaryOwner && (
                      <button
                        type="button"
                        onClick={() => handleToggleVerified(selectedMember)}
                        className={`px-2.5 py-1 rounded-xl text-[10px] font-black border flex items-center gap-1 cursor-pointer ${
                          selectedMember.verified
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-sky-50 text-sky-700 border-sky-200'
                        }`}
                      >
                        <BadgeCheck className="w-3 h-3" />
                        <span>{selectedMember.verified ? 'حساب موثق ✓' : 'منح التوثيق'}</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-600 block mb-1">الاسم المعروض</label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-400"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-600 block mb-1">الحالة وعلم الدولة</label>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={editStatus || 'online'}
                          onChange={(e) => setEditStatus(e.target.value as User['status'])}
                          className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-400"
                        >
                          <option value="online">متصل 🟢</option>
                          <option value="away">بالخارج 🌙</option>
                          <option value="busy">مشغول ⛔</option>
                          <option value="offline">غير متصل ⚪</option>
                        </select>
                        <input
                          type="text"
                          value={editCountryFlag}
                          onChange={(e) => setEditCountryFlag(e.target.value)}
                          placeholder="🇪🇬"
                          className="w-14 text-center bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-600 block mb-1">الصورة الشخصية (رابط أو رفع مضغوط)</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={editAvatar}
                        onChange={(e) => setEditAvatar(e.target.value)}
                        placeholder="https://..."
                        dir="ltr"
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-400"
                      />
                      <label className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-black flex items-center gap-1 cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        <span>رفع صورة</span>
                        <input type="file" accept="image/*" onChange={handleUploadMemberAvatar} className="hidden" />
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-600 block mb-1">النبذة التعريفية (Bio)</label>
                    <input
                      type="text"
                      value={editBio}
                      onChange={(e) => setEditBio(e.target.value)}
                      placeholder="نبذة عن العضو..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-400"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isSavingMemberEdit || !editName.trim()}
                    onClick={() => handleSaveMemberProfileEdits(selectedMember)}
                    className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingMemberEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    <span>حفظ تعديلات البيانات فوراً</span>
                  </button>
                </div>

                {/* 2. Role & VIP Permissions */}
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5 shadow-2xs">
                  <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-amber-500" />
                    <span>الترقية وتغيير الرتبة والصلاحيات</span>
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={editRole}
                      disabled={selectedMember.role === 'owner' && !isPrimaryOwner}
                      onChange={(e) => {
                        const r = e.target.value as UserRole;
                        setEditRole(r);
                        const opt = ROLE_OPTIONS.find((o) => o.value === r);
                        setEditVipBadge(opt?.badge || (r === 'owner' ? 'المالك 👑' : ''));
                      }}
                      className="bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2 text-xs font-black text-indigo-900"
                    >
                      {isPrimaryOwner && <option value="owner">المالك 👑</option>}
                      {ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={editVipBadge}
                      onChange={(e) => setEditVipBadge(e.target.value)}
                      placeholder="مسمى الشارة / اللقب (اختياري)"
                      className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSetRole(selectedMember, editRole, editVipBadge)}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-white text-xs font-black flex items-center gap-1 shadow-xs cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>تطبيق الرتبة واللقب</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddBadge(selectedMember, 'أكثر الهدايا')}
                      className="px-2.5 py-1.5 rounded-xl bg-pink-50 border border-pink-200 text-pink-700 text-[11px] font-bold cursor-pointer"
                    >
                      + شارة 🎁 أكثر الهدايا
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddBadge(selectedMember, 'صوت ماسي')}
                      className="px-2.5 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 text-[11px] font-bold cursor-pointer"
                    >
                      + شارة 🎙️ صوت ماسي
                    </button>
                  </div>
                </div>

                {/* 3. Ban (Temp / Permanent) & Unban & Mute */}
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5 shadow-2xs">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                      <Ban className="w-3.5 h-3.5 text-rose-600" />
                      <span>الحظر وفك الحظر والكتم</span>
                    </span>
                    {isMemberBannedNow(selectedMember) ? (
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-black">
                        {selectedMember.isBanned
                          ? '🚫 محظور دائماً'
                          : `⏳ محظور مؤقتاً حتى ${formatArabicDateTime(selectedMember.bannedUntil)}`}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black">
                        ✅ حساب نشط غير محظور
                      </span>
                    )}
                  </div>

                  <input
                    type="text"
                    value={banReasonInput}
                    onChange={(e) => setBanReasonInput(e.target.value)}
                    placeholder="سبب الحظر (اختياري)..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900"
                  />

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleTempBan(selectedMember, 60 * 60 * 1000, 'ساعة واحدة', banReasonInput)}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                    >
                      <Clock className="w-3 h-3" />
                      <span>حظر 1 ساعة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTempBan(selectedMember, 24 * 60 * 60 * 1000, '24 ساعة', banReasonInput)}
                      className="px-2.5 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-300 text-orange-800 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                    >
                      <Clock className="w-3 h-3" />
                      <span>حظر 24 ساعة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTempBan(selectedMember, 7 * 24 * 60 * 60 * 1000, '7 أيام', banReasonInput)}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                    >
                      <Clock className="w-3 h-3" />
                      <span>حظر 7 أيام</span>
                    </button>

                    {!selectedMember.isBanned && (
                      <button
                        type="button"
                        onClick={async () => {
                          const reasonTxt = banReasonInput.trim() || 'حظر دائم من الإدارة';
                          const updates: Partial<User> = {
                            isBanned: true,
                            bannedUntil: null,
                            banReason: reasonTxt,
                          };
                          await adminUpdateUser(selectedMember.id, updates, {
                            actorId: currentUser.id,
                            actorName: currentUser.name,
                            actorAvatar: currentUser.avatar,
                            targetUserName: selectedMember.name,
                            actionType: 'ban_user',
                            reason: reasonTxt,
                          });
                          setUsersList((prev) => prev.map((u) => (u.id === selectedMember.id ? { ...u, ...updates } : u)));
                          if (onUserModified) onUserModified({ id: selectedMember.id, ...updates });
                          showNotification(`تم حظر ${selectedMember.name} دائماً 🚫`);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <Ban className="w-3 h-3" />
                        <span>حظر دائم 🚫</span>
                      </button>
                    )}

                    {isMemberBannedNow(selectedMember) && (
                      <button
                        type="button"
                        onClick={() => handleToggleBan(selectedMember)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        <span>فك الحظر الآن ✅</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleTimedMute(selectedMember, 10)}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                    >
                      <VolumeX className="w-3.5 h-3.5" />
                      <span>كتم 10 د</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTimedMute(selectedMember, 60)}
                      className="px-2.5 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-300 text-orange-800 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                    >
                      <VolumeX className="w-3.5 h-3.5" />
                      <span>كتم ساعة</span>
                    </button>
                    {(selectedMember.isMuted || (selectedMember.mutedUntil && selectedMember.mutedUntil > Date.now())) && (
                      <button
                        type="button"
                        onClick={() => handleTimedMute(selectedMember, 0)}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>إلغاء الكتم</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        const nextWarnings = (Number(selectedMember.warningsCount) || 0) + 1;
                        const autoMute = nextWarnings >= 3;
                        const updates: Partial<User> = {
                          warningsCount: nextWarnings,
                          ...(autoMute ? { isMuted: true, mutedUntil: Date.now() + 10 * 60 * 1000, muteReason: '3 تحذيرات' } : {}),
                        };
                        await adminUpdateUser(selectedMember.id, updates, {
                          actorId: currentUser.id,
                          actorName: currentUser.name,
                          actorAvatar: currentUser.avatar,
                          targetUserName: selectedMember.name,
                          actionType: 'warning',
                          reason: banReasonInput.trim() || `تحذير إداري #${nextWarnings}`,
                        });
                        setUsersList((prev) => prev.map((u) => (u.id === selectedMember.id ? { ...u, ...updates } : u)));
                        if (onUserModified) onUserModified({ id: selectedMember.id, ...updates });
                        showNotification(autoMute ? `تحذير #${nextWarnings} — كتم تلقائي 10 دقائق` : `تم تسجيل تحذير #${nextWarnings}`);
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                      <span>تحذير ({selectedMember.warningsCount || 0})</span>
                    </button>
                  </div>
                </div>

                {isPrimaryOwner && (
                {/* 4. Coins Management */}
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                      <Coins className="w-3.5 h-3.5 text-amber-500" />
                      <span>إدارة الكوينز والرصيد (سجل فوري)</span>
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-black">
                      {(selectedMember.coins || 0).toLocaleString()} 🪙
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={0}
                      value={coinsAmountInput}
                      onChange={(e) => setCoinsAmountInput(e.target.value)}
                      placeholder="المبلغ بالكوينز..."
                      className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900"
                    />
                    <input
                      type="text"
                      value={coinsNoteInput}
                      onChange={(e) => setCoinsNoteInput(e.target.value)}
                      placeholder="ملاحظة العملية (اختياري)..."
                      className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {[100, 500, 1000, 5000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCoinsAmountInput(String(preset))}
                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                      >
                        {preset.toLocaleString()} 🪙
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const amt = Math.max(0, Math.floor(Number(coinsAmountInput) || 0));
                        if (amt > 0) handleAdjustCoins(selectedMember, amt, 'add', coinsNoteInput.trim());
                      }}
                      className="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const amt = Math.max(0, Math.floor(Number(coinsAmountInput) || 0));
                        if (amt > 0) handleAdjustCoins(selectedMember, amt, 'deduct', coinsNoteInput.trim());
                      }}
                      className="py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                      <span>خصم</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const amt = Math.max(0, Math.floor(Number(coinsAmountInput) || 0));
                        handleAdjustCoins(selectedMember, amt, 'set', coinsNoteInput.trim());
                      }}
                      className="py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <span>تعيين (=)</span>
                    </button>
                  </div>
                </div>
                )}

              </div>
            </div>
          </div>
        )}

        {/* Backup Restore Confirmation Dialog */}
        {confirmRestoreSnapshot && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-0 z-[225] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in"
          >
            <div className="w-full max-w-sm bg-white border border-amber-300 rounded-3xl p-5 shadow-2xl space-y-4 text-right">
              <div className="flex items-center gap-2 text-amber-700">
                <RotateCcw className="w-5 h-5" />
                <h4 className="text-sm font-black text-slate-900">تأكيد استعادة النسخة الاحتياطية</h4>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                هل أنت متأكد من استعادة بيانات اللقطة{' '}
                <span className="font-mono font-black text-slate-900">{confirmRestoreSnapshot.id}</span>؟
                سيتم تحديث بيانات الأعضاء والغرف بما يتطابق مع هذه النسخة ({confirmRestoreSnapshot.usersCount} عضو، {confirmRestoreSnapshot.roomsCount} غرفة).
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isRestoringBackup}
                  onClick={handleConfirmRestoreBackup}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {isRestoringBackup ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>{isRestoringBackup ? 'جاري الاستعادة...' : 'تأكيد الاستعادة الآن'}</span>
                </button>
                <button
                  type="button"
                  disabled={isRestoringBackup}
                  onClick={() => setConfirmRestoreSnapshot(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Secret Inspector Full Conversation Overlay */}
        {fullInspectorOpen && selectedThread && isPrimaryOwner && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              setFullInspectorOpen(false);
            }}
            className="fixed inset-0 z-[230] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-2 sm:p-4"
            dir="rtl"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl max-h-[90vh] bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-2xl flex flex-col text-slate-900"
            >
              <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <MessageSquareLock className="w-4 h-4 text-amber-400 shrink-0" />
                    <h4 className="text-xs sm:text-sm font-black text-amber-300 truncate">
                      السجل الكامل للمحادثة:{' '}
                      {(selectedThread.participants || [])
                        .map((pid) => usersList.find((u) => u.id === pid)?.name || pid)
                        .join(' ↔ ') || selectedThread.chatId}
                    </h4>
                  </div>
                  <p className="text-[10.5px] text-slate-300 mt-0.5">
                    إجمالي الرسائل المحمّلة: {fullInspectorMessages.length} • قراءة صامتة بدون إشعار الأطراف
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFullInspectorOpen(false)}
                  className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 bg-slate-50">
                {loadingFullInspector && fullInspectorMessages.length === 0 ? (
                  <div className="py-16 flex items-center justify-center gap-2 text-slate-500 text-xs font-bold">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري تحميل المحادثة الكاملة...</span>
                  </div>
                ) : fullInspectorMessages.length === 0 ? (
                  <div className="py-16 text-center text-slate-500 text-xs font-bold">
                    لا توجد رسائل مسجلة في هذه المحادثة
                  </div>
                ) : (
                  fullInspectorMessages.map((m) => {
                    const isHighlighted = highlightedMessageId === m.id;
                    const firstParticipant = selectedThread.participants?.[0];
                    const isFirstSide = Boolean(firstParticipant && m.senderId === firstParticipant);
                    return (
                      <div
                        key={m.id}
                        ref={(el) => {
                          if (el) inspectorMsgRefs.current.set(m.id, el);
                          else inspectorMsgRefs.current.delete(m.id);
                        }}
                        className={`flex ${isFirstSide ? 'justify-start' : 'justify-end'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 border text-xs space-y-1 shadow-2xs transition-all ${
                            isHighlighted
                              ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-400/70 shadow-md'
                              : isFirstSide
                              ? 'bg-white border-slate-200'
                              : 'bg-indigo-50/75 border-indigo-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 text-[10px]">
                            <span className="font-black text-indigo-700">
                              {m.senderName || m.senderId}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {isHighlighted && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-500 text-slate-950 font-black text-[9px]">
                                  الرسالة المختارة
                                </span>
                              )}
                              <span className="text-slate-400 font-mono">
                                {formatArabicDateTime(m.timestamp)}
                              </span>
                            </div>
                          </div>
                          {(m.type === 'video' || m.mediaType === 'video' || (m as any).videoUrl) && (m.mediaUrl || (m as any).videoUrl) ? (
                            <div className="mt-1.5 space-y-1">
                              <video
                                controls
                                playsInline
                                preload="metadata"
                                src={(m as any).videoUrl || m.mediaUrl}
                                className="w-full max-w-[300px] max-h-60 rounded-xl border border-slate-200 bg-black"
                              />
                              <a
                                href={(m as any).videoUrl || m.mediaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-block text-[10px] font-bold text-indigo-600 hover:underline"
                              >
                                فتح الفيديو في نافذة مستقلة ↗
                              </a>
                            </div>
                          ) : (m.imageUrl || (m.mediaUrl && m.mediaType !== 'video')) ? (
                            <img
                              src={m.imageUrl || m.mediaUrl}
                              alt="صورة مرفقة"
                              className="max-h-48 rounded-xl border border-slate-200 object-cover mt-1"
                            />
                          ) : null}
                          {(m.audioUrl || m.voiceUrl || (m.type === 'voice' && m.mediaUrl)) && (
                            <div className="mt-1.5 space-y-1">
                              <audio
                                controls
                                preload="metadata"
                                src={m.audioUrl || m.voiceUrl || m.mediaUrl}
                                className="w-full max-w-[260px] h-9"
                              />
                            </div>
                          )}
                          <p className="text-slate-900 font-medium break-words whitespace-pre-wrap leading-relaxed">
                            {m.content || m.text || (m.type === 'gift' ? `🎁 هدية: ${m.gift?.name || ''}` : m.type === 'video' || m.mediaType === 'video' ? '🎥 مقطع فيديو' : m.type === 'voice' ? '🎤 رسالة صوتية' : m.type === 'image' ? '🖼️ صورة' : `[${m.type}]`)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between text-xs shrink-0">
                <span className="text-[11px] font-bold text-slate-500">
                  {loadingFullInspector ? 'جاري استكمال باقي الأرشيف...' : 'تم عرض السجل الكامل للمحادثة'}
                </span>
                <button
                  type="button"
                  onClick={() => setFullInspectorOpen(false)}
                  className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Receipt Screenshot Zoom Lightbox Modal */}
        {receiptPreviewOrder && receiptPreviewOrder.screenshotUrl && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              setReceiptPreviewOrder(null);
            }}
            className="fixed inset-0 z-[240] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-6"
            dir="rtl"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
            >
              <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h4 className="text-sm font-black text-amber-300 truncate">
                    إيصال تحويل: {receiptPreviewOrder.userName || receiptPreviewOrder.userId}
                  </h4>
                  <p className="text-[11px] text-slate-300 font-mono">
                    {receiptPreviewOrder.amount} ج.م • مرجع: {receiptPreviewOrder.transactionRef || '—'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptPreviewOrder(null)}
                  className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 overflow-y-auto flex-1 bg-slate-100 flex items-center justify-center">
                <img
                  src={receiptPreviewOrder.screenshotUrl}
                  alt="صورة إيصال التحويل المكبرة"
                  className="max-w-full max-h-[65vh] rounded-2xl object-contain border border-slate-300 shadow-lg bg-white"
                />
              </div>
              {receiptPreviewOrder.status === 'pending' && (
                <div className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await handleApprovePayment(receiptPreviewOrder);
                      setReceiptPreviewOrder(null);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs cursor-pointer"
                  >
                    اعتماد وتفعيل الآن ✅
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await handleRejectPayment(receiptPreviewOrder.id);
                      setReceiptPreviewOrder(null);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-xs cursor-pointer"
                  >
                    رفض ❌
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
