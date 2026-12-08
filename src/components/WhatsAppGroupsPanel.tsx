import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  Plus,
  Search,
  Send,
  Image as ImageIcon,
  Smile,
  X,
  ArrowRight,
  Settings2,
  UserPlus,
  LogOut,
  Trash2,
  Check,
  Reply,
  ChevronDown,
  MessageSquare,
  Crown,
  Loader2,
} from 'lucide-react';
import { Friend, GroupMessage, User, WhatsAppGroup } from '../types/chat';
import {
  addGroupMembers,
  createWhatsAppGroup,
  markGroupAsRead,
  removeGroupMember,
  sendGroupMessage,
  setGroupTyping,
  subscribeToGroupMessages,
  subscribeToGroupTyping,
  subscribeToUserGroups,
  toggleGroupMessageReaction,
  updateWhatsAppGroupInfo,
} from '../services/groupsService';
import { uploadPrivateChatMedia } from '../services/firebase';
import { AvatarWithFrame } from './AvatarWithFrame';
import { InlineRichText } from './InlineRichText';
import { CURATED_EMOJIS } from '../data/stickers';
import { compressImageFileToBlob } from '../utils/imageCompression';
import { validateChatImageFile } from '../utils/imageModeration';
import { formatCompactArabicDateTime, formatRelativeArabicTime } from '../utils/dateFormat';
import { getRankDisplayMeta } from '../utils/userRanks';
import { toast } from '../utils/appToast';
import { sounds } from '../utils/soundEffects';

interface WhatsAppGroupsPanelProps {
  currentUser: User;
  onlineUsers: User[];
  allUsers?: User[];
  friendsList?: Friend[];
  onOpenUserProfile?: (user: User) => void;
}

const GROUP_QUICK_REACTIONS = ['❤️', '👍', '😂', '😮', '🔥'] as const;

export const WhatsAppGroupsPanel: React.FC<WhatsAppGroupsPanelProps> = ({
  currentUser,
  onlineUsers,
  allUsers = [],
  friendsList = [],
  onOpenUserProfile,
}) => {
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  // Create group state
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newAvatarUrl, setNewAvatarUrl] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<Record<string, boolean>>({});
  const [isCreating, setIsCreating] = useState(false);
  const createAvatarInputRef = useRef<HTMLInputElement>(null);

  // Active group chat state
  const [groupMessages, setGroupMessages] = useState<GroupMessage[]>([]);
  const [typingNames, setTypingNames] = useState<string[]>([]);
  const [messageInput, setMessageInput] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [replyTo, setReplyTo] = useState<GroupMessage['replyTo'] | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  // Group info & add members state
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [isSavingInfo, setIsSavingInfo] = useState(false);
  const [isAddMembersOpen, setIsAddMembersOpen] = useState(false);
  const [addMembersSearch, setAddMembersSearch] = useState('');
  const [addSelectedIds, setAddSelectedIds] = useState<Record<string, boolean>>({});

  // Scroll & unread below counter inside active group chat
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const chatImageInputRef = useRef<HTMLInputElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isNearBottomRef = useRef(true);
  const baselineLastMsgIdRef = useRef<string | null>(null);
  const [newBelowCount, setNewBelowCount] = useState(0);

  useEffect(() => {
    if (!currentUser?.id) return;
    return subscribeToUserGroups(currentUser.id, setGroups);
  }, [currentUser?.id]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || null,
    [groups, activeGroupId]
  );

  // Candidate users pool sorted: Friends -> Online -> Registered
  const candidateUsers = useMemo(() => {
    const map = new Map<string, User>();
    const onlineSet = new Set(onlineUsers.map((u) => u.id));
    const friendSet = new Set(friendsList.map((f) => f.friendId || f.id));

    allUsers.forEach((u) => {
      if (u?.id && u.id !== currentUser.id) map.set(u.id, u);
    });
    onlineUsers.forEach((u) => {
      if (u?.id && u.id !== currentUser.id) map.set(u.id, { ...map.get(u.id), ...u });
    });
    friendsList.forEach((f) => {
      const fid = f.friendId || f.id;
      if (!fid || fid === currentUser.id || map.has(fid)) return;
      map.set(fid, {
        id: fid,
        name: f.name,
        username: f.name,
        avatar: f.avatar || '',
        countryFlag: f.countryFlag || '🇪🇬',
        role: (f.role as User['role']) || 'member',
        vipBadge: f.vipBadge || '',
        coins: 0,
        earningsEgp: 0,
        status: onlineSet.has(fid) ? 'online' : 'offline',
      } as User);
    });

    return Array.from(map.values()).sort((a, b) => {
      const aFriend = friendSet.has(a.id) ? 2 : 0;
      const bFriend = friendSet.has(b.id) ? 2 : 0;
      const aOn = onlineSet.has(a.id) ? 1 : 0;
      const bOn = onlineSet.has(b.id) ? 1 : 0;
      const scoreDiff = bFriend + bOn - (aFriend + aOn);
      if (scoreDiff !== 0) return scoreDiff;
      return (a.name || '').localeCompare(b.name || '', 'ar');
    });
  }, [allUsers, onlineUsers, friendsList, currentUser.id]);

  const filteredCandidates = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return candidateUsers.slice(0, 60);
    return candidateUsers
      .filter((u) => `${u.name || ''} ${u.username || ''}`.toLowerCase().includes(q))
      .slice(0, 60);
  }, [candidateUsers, memberSearch]);

  // Subscribe to active group messages & typing
  useEffect(() => {
    if (!activeGroupId) {
      setGroupMessages([]);
      setTypingNames([]);
      setNewBelowCount(0);
      baselineLastMsgIdRef.current = null;
      return;
    }

    markGroupAsRead(activeGroupId, currentUser.id);
    const unsubMsgs = subscribeToGroupMessages(activeGroupId, (msgs) => {
      setGroupMessages(msgs);
      markGroupAsRead(activeGroupId, currentUser.id);
    });
    const unsubTyping = subscribeToGroupTyping(activeGroupId, currentUser.id, setTypingNames);

    return () => {
      unsubMsgs();
      unsubTyping();
      setGroupTyping(activeGroupId, currentUser, false).catch(() => {});
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
    };
  }, [activeGroupId, currentUser.id]);

  // Smart scroll handling + exact baseline tracking for "الأحدث" pill
  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el || !activeGroupId) return;
    if (isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      baselineLastMsgIdRef.current = groupMessages[groupMessages.length - 1]?.id || null;
      setNewBelowCount(0);
      return;
    }

    const baseId = baselineLastMsgIdRef.current;
    if (!baseId) {
      setNewBelowCount(0);
      return;
    }
    const baseIdx = groupMessages.findIndex((m) => m.id === baseId);
    if (baseIdx === -1) return;
    const count = groupMessages
      .slice(baseIdx + 1)
      .filter((m) => m.senderId !== currentUser.id && m.senderId !== 'system').length;
    setNewBelowCount(count);
  }, [groupMessages, activeGroupId, currentUser.id]);

  const handleChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - (el.scrollTop + el.clientHeight);
    const nearBottom = distance <= 72;
    if (nearBottom) {
      isNearBottomRef.current = true;
      baselineLastMsgIdRef.current = groupMessages[groupMessages.length - 1]?.id || null;
      if (newBelowCount > 0) setNewBelowCount(0);
    } else if (isNearBottomRef.current) {
      isNearBottomRef.current = false;
      baselineLastMsgIdRef.current = groupMessages[groupMessages.length - 1]?.id || null;
    }
  };

  const scrollToBottom = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    isNearBottomRef.current = true;
    baselineLastMsgIdRef.current = groupMessages[groupMessages.length - 1]?.id || null;
    setNewBelowCount(0);
  };

  const handleSelectCreateAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const check = await validateChatImageFile(file);
    if (!check.allowed) {
      toast.error(check.reason || 'ملف غير صالح');
      return;
    }
    try {
      const { dataUrl } = await compressImageFileToBlob(file, {
        maxWidth: 360,
        maxHeight: 360,
        maxBytes: 75 * 1024,
      });
      setNewAvatarUrl(dataUrl);
    } catch {
      toast.error('تعذر معالجة صورة الجروب');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) {
      toast.error('يرجى كتابة اسم الجروب أولاً');
      return;
    }
    if (isCreating) return;
    setIsCreating(true);
    try {
      const pickedMembers = candidateUsers.filter((u) => selectedMemberIds[u.id]);
      const created = await createWhatsAppGroup({
        name: cleanName,
        description: newDescription,
        avatarUrl: newAvatarUrl,
        creator: currentUser,
        initialMembers: pickedMembers,
      });
      toast.success(`تم إنشاء جروب "${created.name}" بنجاح 🎉`);
      setNewName('');
      setNewDescription('');
      setNewAvatarUrl('');
      setSelectedMemberIds({});
      setMemberSearch('');
      setIsCreateOpen(false);
      isNearBottomRef.current = true;
      setActiveGroupId(created.id);
    } catch {
      toast.error('تعذر إنشاء الجروب، تأكد من الاتصال وحاول مجدداً');
    } finally {
      setIsCreating(false);
    }
  };

  const handleInputTyping = (val: string) => {
    setMessageInput(val);
    if (!activeGroupId) return;
    if (val.trim()) {
      setGroupTyping(activeGroupId, currentUser, true).catch(() => {});
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => {
        setGroupTyping(activeGroupId, currentUser, false).catch(() => {});
      }, 3200);
    } else {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      setGroupTyping(activeGroupId, currentUser, false).catch(() => {});
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroupId || !messageInput.trim() || isSending) return;
    const text = messageInput.trim();
    setMessageInput('');
    setShowEmojiPicker(false);
    const activeReply = replyTo;
    setReplyTo(null);
    setIsSending(true);
    setGroupTyping(activeGroupId, currentUser, false).catch(() => {});
    try {
      await sendGroupMessage({
        groupId: activeGroupId,
        sender: currentUser,
        content: text,
        type: 'text',
        replyTo: activeReply || undefined,
      });
      sounds.playMessageSent();
      setTimeout(scrollToBottom, 50);
    } catch {
      setMessageInput(text);
      toast.error('تعذر إرسال الرسالة، حاول مجدداً');
    } finally {
      setIsSending(false);
    }
  };

  const handleSendGroupImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeGroupId || isUploadingImage) return;
    const check = await validateChatImageFile(file);
    if (!check.allowed) {
      toast.error(check.reason || 'ملف الصورة غير صالح');
      return;
    }
    setIsUploadingImage(true);
    try {
      const { blob, dataUrl } = await compressImageFileToBlob(file, {
        maxWidth: 960,
        maxHeight: 960,
        maxBytes: 180 * 1024,
      });
      let mediaUrl = dataUrl;
      try {
        const compressedFile = new File([blob], `grp_${Date.now()}.jpg`, { type: 'image/jpeg' });
        const uploaded = await uploadPrivateChatMedia(compressedFile, `group_${activeGroupId}`);
        if (uploaded?.url) mediaUrl = uploaded.url;
      } catch {}
      await sendGroupMessage({
        groupId: activeGroupId,
        sender: currentUser,
        content: '📷 صورة',
        type: 'image',
        mediaUrl,
        replyTo: replyTo || undefined,
      });
      setReplyTo(null);
      sounds.playMessageSent();
      setTimeout(scrollToBottom, 60);
    } catch {
      toast.error('تعذر رفع الصورة للجروب');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const isGroupAdmin = useMemo(() => {
    if (!activeGroup) return false;
    return activeGroup.creatorId === currentUser.id || Boolean(activeGroup.admins?.[currentUser.id]);
  }, [activeGroup, currentUser.id]);

  const activeGroupMembersList = useMemo(() => {
    if (!activeGroup?.members) return [];
    return Object.values(activeGroup.members).sort((a, b) => {
      if (a.id === activeGroup.creatorId) return -1;
      if (b.id === activeGroup.creatorId) return 1;
      return (a.name || '').localeCompare(b.name || '', 'ar');
    });
  }, [activeGroup]);

  const addableCandidates = useMemo(() => {
    const currentMemberIds = new Set(Object.keys(activeGroup?.members || {}));
    const q = addMembersSearch.trim().toLowerCase();
    return candidateUsers
      .filter((u) => !currentMemberIds.has(u.id))
      .filter((u) => !q || `${u.name || ''} ${u.username || ''}`.toLowerCase().includes(q))
      .slice(0, 60);
  }, [candidateUsers, activeGroup, addMembersSearch]);

  const handleSaveGroupInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !editName.trim() || isSavingInfo) return;
    setIsSavingInfo(true);
    try {
      await updateWhatsAppGroupInfo(activeGroup.id, {
        name: editName.trim(),
        description: editDesc.trim(),
      });
      toast.success('تم تحديث بيانات الجروب ✅');
      setIsInfoOpen(false);
    } catch {
      toast.error('تعذر تحديث بيانات الجروب');
    } finally {
      setIsSavingInfo(false);
    }
  };

  const handleConfirmAddMembers = async () => {
    if (!activeGroup) return;
    const toAdd = addableCandidates.filter((u) => addSelectedIds[u.id]);
    if (toAdd.length === 0) return;
    try {
      await addGroupMembers(activeGroup.id, toAdd, currentUser.name);
      toast.success(`تمت إضافة ${toAdd.length} عضو للجروب 🎉`);
      setAddSelectedIds({});
      setAddMembersSearch('');
      setIsAddMembersOpen(false);
    } catch {
      toast.error('تعذر إضافة الأعضاء');
    }
  };

  const totalUnreadGroupsCount = useMemo(() => {
    return groups.filter((g) => (g.lastTimestamp || 0) > (g.lastReadBy?.[currentUser.id] || 0)).length;
  }, [groups, currentUser.id]);

  return (
    <section
      dir="rtl"
      className="bg-white/95 dark:bg-slate-900/95 border border-emerald-200/80 dark:border-emerald-900/60 rounded-2xl p-2.5 sm:p-3 shadow-sm space-y-2.5"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                مجموعات شات مصر (جروبات)
              </h2>
              {totalUnreadGroupsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black tabular-nums">
                  {totalUnreadGroupsCount} جديد
                </span>
              )}
            </div>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
              جروبات واتساب فورية بين الأصدقاء والأعضاء على مدار الساعة
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="px-3 py-1.5 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-[11px] font-black flex items-center gap-1 shadow-xs active:scale-95 transition cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>إنشاء جروب</span>
        </button>
      </div>

      {/* Groups List */}
      {groups.length === 0 ? (
        <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-dashed border-emerald-300/80 dark:border-emerald-800/70 p-3 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-right">
          <p className="text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
            لم تنضم إلى أي جروب بعد — أنشئ جروبك الخاص واجمع أصدقاءك الآن 💬
          </p>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black shrink-0 cursor-pointer transition"
          >
            ابدأ جروب الآن +
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {groups.map((g) => {
            const memberCount = Object.keys(g.members || {}).length;
            const myLastRead = g.lastReadBy?.[currentUser.id] || 0;
            const hasUnread = (g.lastTimestamp || 0) > myLastRead;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  isNearBottomRef.current = true;
                  setActiveGroupId(g.id);
                }}
                className={`w-full text-right p-2.5 rounded-xl border transition flex items-center gap-2.5 cursor-pointer ${
                  hasUnread
                    ? 'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-700 shadow-xs'
                    : 'bg-slate-50/80 dark:bg-slate-800/70 hover:bg-emerald-50/60 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="relative w-11 h-11 rounded-full bg-gradient-to-br from-emerald-500 to-teal-700 text-white flex items-center justify-center font-black text-sm shrink-0 overflow-hidden border border-emerald-200 dark:border-emerald-700">
                  {g.avatarUrl ? (
                    <img src={g.avatarUrl} alt={g.name} className="w-full h-full object-cover" />
                  ) : (
                    <span>{g.name.slice(0, 2)}</span>
                  )}
                  {hasUnread && (
                    <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                      {g.name}
                    </span>
                    <span className="text-[10px] font-bold text-slate-400 shrink-0">
                      {formatRelativeArabicTime(g.lastTimestamp || g.createdAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1.5 mt-0.5">
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                      {g.lastSenderName ? `${g.lastSenderName}: ` : ''}
                      {g.lastMessage || 'اضغط لبدء المحادثة'}
                    </p>
                    <span className="px-1.5 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[9.5px] font-black shrink-0 tabular-nums">
                      {memberCount} عضو
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Create Group Modal */}
      {isCreateOpen && (
        <div
          dir="rtl"
          onClick={() => !isCreating && setIsCreateOpen(false)}
          className="fixed inset-0 z-[205] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="px-4 py-3 bg-gradient-to-l from-emerald-600 to-teal-700 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4" />
                <h3 className="text-sm font-black">إنشاء جروب جديد</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateGroup} className="p-4 space-y-3 overflow-y-auto flex-1">
              <div className="flex items-center gap-3">
                <input
                  ref={createAvatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleSelectCreateAvatar}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => createAvatarInputRef.current?.click()}
                  className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950 border-2 border-dashed border-emerald-400 flex flex-col items-center justify-center text-emerald-700 dark:text-emerald-300 overflow-hidden shrink-0 cursor-pointer hover:brightness-95"
                  title="اختيار صورة الجروب"
                >
                  {newAvatarUrl ? (
                    <img src={newAvatarUrl} alt="صورة الجروب" className="w-full h-full object-cover" />
                  ) : (
                    <>
                      <ImageIcon className="w-4 h-4" />
                      <span className="text-[9px] font-black mt-0.5">صورة</span>
                    </>
                  )}
                </button>
                <div className="flex-1 space-y-1.5">
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="اسم الجروب (مثال: شلة السهر 🌙)"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                  <input
                    type="text"
                    maxLength={240}
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="وصف قصير للجروب (اختياري)"
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-800 dark:text-slate-200 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-800 dark:text-slate-200">
                    إضافة أعضاء ({Object.values(selectedMemberIds).filter(Boolean).length} محدد)
                  </span>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="ابحث عن صديق أو عضو لإضافته..."
                    className="w-full pr-8 pl-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="max-h-48 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-800 rounded-xl p-1.5">
                  {filteredCandidates.length === 0 ? (
                    <p className="text-[11px] text-slate-500 text-center py-4">لا يوجد أعضاء مطابقون</p>
                  ) : (
                    filteredCandidates.map((u) => {
                      const checked = Boolean(selectedMemberIds[u.id]);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() =>
                            setSelectedMemberIds((prev) => ({ ...prev, [u.id]: !prev[u.id] }))
                          }
                          className={`w-full p-1.5 rounded-lg flex items-center justify-between gap-2 text-right cursor-pointer transition ${
                            checked
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <AvatarWithFrame user={u} size="xs" showOnlineDot />
                            <div className="min-w-0">
                              <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                                {u.name}
                              </p>
                              <p className="text-[10px] text-slate-500 truncate">
                                {getRankDisplayMeta(u.role, u.vipBadge).label}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-200 dark:bg-slate-700 text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={isCreating || !newName.trim()}
                className="w-full py-2.5 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white text-xs font-black cursor-pointer transition shadow-sm"
              >
                {isCreating ? 'جاري إنشاء الجروب...' : 'إنشاء الجروب الآن 🎉'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Active WhatsApp-Style Group Chat Drawer/Modal */}
      {activeGroup && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[190] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full h-full sm:h-[88vh] sm:max-w-2xl bg-[#efeae2] dark:bg-slate-950 sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col border border-emerald-200/60 dark:border-slate-800">
            {/* Chat Header */}
            <div className="px-3 py-2.5 bg-gradient-to-l from-emerald-700 via-emerald-600 to-teal-700 text-white flex items-center justify-between gap-2 shrink-0 shadow-sm">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setActiveGroupId(null);
                    setIsInfoOpen(false);
                  }}
                  aria-label="رجوع"
                  className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer shrink-0"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditName(activeGroup.name);
                    setEditDesc(activeGroup.description || '');
                    setIsInfoOpen(true);
                  }}
                  className="flex items-center gap-2 min-w-0 text-right cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center font-black text-xs overflow-hidden shrink-0 border border-white/30">
                    {activeGroup.avatarUrl ? (
                      <img src={activeGroup.avatarUrl} alt={activeGroup.name} className="w-full h-full object-cover" />
                    ) : (
                      <span>{activeGroup.name.slice(0, 2)}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-black truncate">{activeGroup.name}</h3>
                    <p className="text-[10px] text-emerald-100 truncate">
                      {typingNames.length > 0
                        ? `${typingNames.slice(0, 2).join(' و ')} يكتب الآن...`
                        : `${activeGroupMembersList.length} عضو • اضغط لمعلومات الجروب`}
                    </p>
                  </div>
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditName(activeGroup.name);
                    setEditDesc(activeGroup.description || '');
                    setIsInfoOpen(true);
                  }}
                  className="p-2 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
                  title="معلومات الجروب والأعضاء"
                >
                  <Settings2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveGroupId(null)}
                  className="p-2 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
                  title="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Messages Feed */}
            <div className="relative flex-1 min-h-0">
              <div
                ref={chatScrollRef}
                onScroll={handleChatScroll}
                className="h-full overflow-y-auto px-3 py-3 space-y-2.5"
              >
                {groupMessages.map((msg) => {
                  if (msg.senderId === 'system' || msg.type === 'system') {
                    return (
                      <div key={msg.id} className="flex justify-center my-1">
                        <span className="px-3 py-1 rounded-full bg-amber-100/95 dark:bg-slate-800 text-amber-900 dark:text-amber-200 text-[10.5px] font-bold shadow-2xs border border-amber-200/70 dark:border-slate-700">
                          {msg.content}
                        </span>
                      </div>
                    );
                  }

                  const isMe = msg.senderId === currentUser.id;
                  const rankMeta = getRankDisplayMeta(msg.senderRole, msg.senderVipBadge);
                  const reactionEntries = Object.entries(msg.reactions || {}).filter(([, c]) => c > 0);
                  const senderProfileObj = {
                    id: msg.senderId,
                    name: msg.senderName,
                    username: msg.senderName,
                    avatar: msg.senderAvatar || '',
                    countryFlag: '🇪🇬',
                    role: msg.senderRole || 'member',
                    vipBadge: msg.senderVipBadge || '',
                    coins: 0,
                    earningsEgp: 0,
                    status: 'online',
                  } as User;

                  return (
                    <div
                      key={msg.id}
                      className={`flex items-end gap-2 ${isMe ? 'flex-row' : 'flex-row-reverse justify-end'}`}
                    >
                      {!isMe && (
                        <AvatarWithFrame
                          user={senderProfileObj}
                          size="xs"
                          onClick={() => onOpenUserProfile?.(senderProfileObj)}
                        />
                      )}

                      <div
                        className={`max-w-[82%] sm:max-w-[72%] rounded-2xl px-3 py-2 shadow-xs border ${
                          isMe
                            ? 'bg-[#d9fdd3] dark:bg-emerald-900/90 border-emerald-200 dark:border-emerald-700 text-slate-900 dark:text-white rounded-br-sm'
                            : 'bg-white dark:bg-slate-800 border-slate-200/90 dark:border-slate-700 text-slate-900 dark:text-white rounded-bl-sm'
                        }`}
                      >
                        {!isMe && (
                          <button
                            type="button"
                            onClick={() => onOpenUserProfile?.(senderProfileObj)}
                            className={`text-[11px] font-black mb-0.5 block hover:underline cursor-pointer ${rankMeta.nameColorClass}`}
                          >
                            {msg.senderName}
                          </button>
                        )}

                        {msg.replyTo && (
                          <div className="mb-1.5 px-2 py-1 rounded-lg bg-black/5 dark:bg-white/10 border-r-2 border-emerald-500 text-[10.5px]">
                            <span className="font-black text-emerald-700 dark:text-emerald-300 block">
                              {msg.replyTo.senderName}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300 line-clamp-1">
                              {msg.replyTo.content}
                            </span>
                          </div>
                        )}

                        {msg.mediaUrl && (
                          <img
                            src={msg.mediaUrl}
                            alt="صورة مرسلة"
                            onClick={() => setLightboxImageUrl(msg.mediaUrl || null)}
                            className="max-h-60 rounded-xl object-cover mb-1.5 cursor-pointer border border-black/10"
                          />
                        )}

                        {msg.content && (
                          <div className="text-xs sm:text-[13px] leading-relaxed break-words">
                            <InlineRichText text={msg.content} />
                          </div>
                        )}

                        {/* Footer row: Timestamp + Reply + Quick Reactions */}
                        <div className="flex flex-wrap items-center justify-between gap-2 mt-1 pt-1 border-t border-black/5 dark:border-white/10">
                          <div className="flex items-center gap-1">
                            {GROUP_QUICK_REACTIONS.map((emoji) => {
                              const picked = msg.userReactions?.[currentUser.id] === emoji;
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() =>
                                    toggleGroupMessageReaction(activeGroup.id, msg.id, emoji, currentUser.id)
                                  }
                                  className={`text-[11px] px-1 rounded transition cursor-pointer ${
                                    picked ? 'bg-emerald-200/80 dark:bg-emerald-700 scale-110' : 'opacity-70 hover:opacity-100'
                                  }`}
                                >
                                  {emoji}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() =>
                                setReplyTo({
                                  id: msg.id,
                                  senderId: msg.senderId,
                                  senderName: msg.senderName,
                                  content: msg.content,
                                })
                              }
                              className="p-0.5 text-slate-500 dark:text-slate-300 hover:text-emerald-700 cursor-pointer"
                              title="رد على الرسالة"
                            >
                              <Reply className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            {reactionEntries.map(([emoji, count]) => (
                              <span
                                key={emoji}
                                className="px-1.5 py-0.5 rounded-full bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-[10px] font-bold"
                              >
                                {emoji} {count}
                              </span>
                            ))}
                            <span className="text-[9.5px] text-slate-500 dark:text-slate-400">
                              {formatCompactArabicDateTime(msg.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {newBelowCount > 0 && (
                <button
                  type="button"
                  onClick={scrollToBottom}
                  className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-black shadow-lg flex items-center gap-1 cursor-pointer animate-bounce"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>الأحدث ({newBelowCount})</span>
                </button>
              )}
            </div>

            {/* Reply Banner */}
            {replyTo && (
              <div className="px-3 py-1.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0 border-r-2 border-emerald-500 pr-2">
                  <span className="text-[10.5px] font-black text-emerald-700 dark:text-emerald-400 block">
                    الرد على {replyTo.senderName}
                  </span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate block">
                    {replyTo.content}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="p-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Emoji Tray */}
            {showEmojiPicker && (
              <div className="px-3 py-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {CURATED_EMOJIS.flatMap((grp) => grp.emojis)
                  .slice(0, 48)
                  .map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => handleInputTyping(`${messageInput}${em}`)}
                      className="text-lg hover:scale-125 transition cursor-pointer"
                    >
                      {em}
                    </button>
                  ))}
              </div>
            )}

            {/* Compose Bar */}
            <form
              onSubmit={handleSendText}
              className="p-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0"
            >
              <input
                ref={chatImageInputRef}
                type="file"
                accept="image/*"
                onChange={handleSendGroupImage}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => setShowEmojiPicker((v) => !v)}
                className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                title="إيموجي"
              >
                <Smile className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={isUploadingImage}
                onClick={() => chatImageInputRef.current?.click()}
                className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-emerald-600 dark:text-emerald-400 cursor-pointer shrink-0 disabled:opacity-50"
                title="إرسال صورة"
              >
                {isUploadingImage ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={messageInput}
                onChange={(e) => handleInputTyping(e.target.value)}
                placeholder="اكتب رسالة للجروب..."
                className="flex-1 px-3 py-2 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={isSending || !messageInput.trim()}
                className="p-2.5 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white cursor-pointer shrink-0 transition"
                title="إرسال"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Group Info & Members Management Modal */}
      {isInfoOpen && activeGroup && (
        <div
          dir="rtl"
          onClick={() => setIsInfoOpen(false)}
          className="fixed inset-0 z-[210] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-emerald-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
          >
            <div className="px-4 py-3 bg-emerald-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4" />
                <h3 className="text-sm font-black">معلومات الجروب ({activeGroupMembersList.length})</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsInfoOpen(false)}
                className="p-1 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              {isGroupAdmin ? (
                <form onSubmit={handleSaveGroupInfo} className="space-y-2 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-2xl border border-slate-200 dark:border-slate-700">
                  <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 block">
                    تعديل اسم ووصف الجروب
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold"
                  />
                  <input
                    type="text"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="وصف الجروب"
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px]"
                  />
                  <button
                    type="submit"
                    disabled={isSavingInfo}
                    className="w-full py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
                  >
                    {isSavingInfo ? 'جاري الحفظ...' : 'حفظ التعديلات ✅'}
                  </button>
                </form>
              ) : (
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <h4 className="text-sm font-black text-slate-900 dark:text-white">{activeGroup.name}</h4>
                  {activeGroup.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{activeGroup.description}</p>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-900 dark:text-white">
                    الأعضاء ({activeGroupMembersList.length})
                  </span>
                  {isGroupAdmin && (
                    <button
                      type="button"
                      onClick={() => setIsAddMembersOpen(true)}
                      className="px-2.5 py-1 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>إضافة أعضاء</span>
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  {activeGroupMembersList.map((member) => {
                    const isCreator = member.id === activeGroup.creatorId;
                    const isAdmin = isCreator || Boolean(activeGroup.admins?.[member.id]);
                    return (
                      <div
                        key={member.id}
                        className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <AvatarWithFrame
                            user={{
                              id: member.id,
                              name: member.name,
                              avatar: member.avatar,
                              role: member.role,
                            }}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                              {member.name}
                            </p>
                            {isAdmin && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-amber-600 dark:text-amber-300">
                                <Crown className="w-2.5 h-2.5" />
                                {isCreator ? 'مؤسس الجروب' : 'مشرف الجروب'}
                              </span>
                            )}
                          </div>
                        </div>

                        {isGroupAdmin && member.id !== currentUser.id && !isCreator && (
                          <button
                            type="button"
                            onClick={async () => {
                              await removeGroupMember(activeGroup.id, member.id, member.name);
                              toast.success(`تمت إزالة ${member.name} من الجروب`);
                            }}
                            className="p-1.5 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 cursor-pointer"
                            title="إزالة العضو"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  await removeGroupMember(activeGroup.id, currentUser.id, currentUser.name);
                  setIsInfoOpen(false);
                  setActiveGroupId(null);
                  toast.success('غادرت الجروب');
                }}
                className="w-full py-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-black flex items-center justify-center gap-1.5 border border-rose-200 dark:border-rose-900 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>مغادرة الجروب</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Members Sub-Modal */}
      {isAddMembersOpen && activeGroup && (
        <div
          dir="rtl"
          onClick={() => setIsAddMembersOpen(false)}
          className="fixed inset-0 z-[220] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-emerald-200 dark:border-slate-800 rounded-3xl p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">إضافة أعضاء إلى {activeGroup.name}</h3>
              <button
                type="button"
                onClick={() => setIsAddMembersOpen(false)}
                className="p-1 rounded-full bg-slate-100 dark:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={addMembersSearch}
              onChange={(e) => setAddMembersSearch(e.target.value)}
              placeholder="ابحث بالاسم..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <div className="max-h-56 overflow-y-auto space-y-1">
              {addableCandidates.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">لا يوجد أعضاء متاحون للإضافة</p>
              ) : (
                addableCandidates.map((u) => {
                  const checked = Boolean(addSelectedIds[u.id]);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setAddSelectedIds((p) => ({ ...p, [u.id]: !p[u.id] }))}
                      className={`w-full p-2 rounded-xl flex items-center justify-between gap-2 text-right cursor-pointer ${
                        checked ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300' : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <AvatarWithFrame user={u} size="xs" showOnlineDot />
                        <span className="text-xs font-black truncate">{u.name}</span>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center ${
                          checked ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <button
              type="button"
              onClick={handleConfirmAddMembers}
              disabled={Object.values(addSelectedIds).filter(Boolean).length === 0}
              className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
            >
              إضافة المحددين للجروب
            </button>
          </div>
        </div>
      )}

      {/* Lightbox for group images */}
      {lightboxImageUrl && (
        <div
          onClick={() => setLightboxImageUrl(null)}
          className="fixed inset-0 z-[230] bg-slate-950/90 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxImageUrl(null)}
            className="fixed top-4 left-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImageUrl}
            alt="صورة بالحجم الكامل"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-2xl object-contain"
          />
        </div>
      )}
    </section>
  );
};
