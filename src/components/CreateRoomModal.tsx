import React, { useState, useEffect } from 'react';
import { 
  X, 
  Sparkles, 
  Plus, 
  Mic, 
  Lock, 
  Coins, 
  ShieldCheck,
  MessageSquare,
  Radio
} from 'lucide-react';
import { Room, RoomCategory, User } from '../types/chat';
import { sounds } from '../utils/soundEffects';

interface CreateRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  onCreateRoom: (room: Room, cost: number) => void;
  defaultRoomType?: 'voice' | 'text_only' | 'live_audio';
}

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onCreateRoom,
  defaultRoomType = 'text_only',
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState(defaultRoomType === 'live_audio' || defaultRoomType === 'voice' ? '🎙️' : '💬');
  const [roomMode, setRoomMode] = useState<'text_only' | 'live_audio'>(
    defaultRoomType === 'live_audio' || defaultRoomType === 'voice' ? 'live_audio' : 'text_only'
  );
  const [isPrivate, setIsPrivate] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const isVoice = defaultRoomType === 'live_audio' || defaultRoomType === 'voice';
    setRoomMode(isVoice ? 'live_audio' : 'text_only');
    setIcon(isVoice ? '🎙️' : '💬');
    setErrorMsg(null);
  }, [isOpen, defaultRoomType]);

  if (!isOpen) return null;

  const iconOptions = [
    { icon: '💬', name: 'دردشة عامة' },
    { icon: '🎙️', name: 'بث صوتي' },
    { icon: '✨', name: 'تعارف وسهر' },
    { icon: '☕', name: 'قهوة وشاي' },
    { icon: '🎶', name: 'طرب وموسيقى' },
    { icon: '🕌', name: 'الركن الديني' },
    { icon: '🎯', name: 'ألعاب وتحدي' },
    { icon: '🎮', name: 'جيمنج' },
    { icon: '📚', name: 'ثقافة وكتب' },
    { icon: '🌙', name: 'سهرة ليلية' },
    { icon: '💎', name: 'مجلس كبار الشخصيات' },
    { icon: '🔥', name: 'ترند ونقاش' },
    { icon: '❤️', name: 'محبة وصداقة' },
    { icon: '🌸', name: 'أجواء هادئة' },
    { icon: '🏆', name: 'بطولات' },
  ];

  const SUBSEQUENT_ROOM_COST = 50;
  const isFirstFreeRoom = (currentUser.roomsCreatedCount || 0) < 1;
  const roomCreationCost = isFirstFreeRoom ? 0 : SUBSEQUENT_ROOM_COST;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    if (roomCreationCost > 0 && currentUser.coins < roomCreationCost) {
      setErrorMsg(`رصيدك الحالي ${currentUser.coins} كوينز. لإنشاء غرفة إضافية تحتاج إلى ${roomCreationCost} كوينز.`);
      return;
    }
    setErrorMsg(null);

    sounds.playMessageSent();
    const isLiveAudio = roomMode === 'live_audio';
    const hostSeatUser: User = {
      id: currentUser.id,
      name: currentUser.name || 'المضيف',
      username: currentUser.username || currentUser.id,
      avatar: currentUser.avatar || '',
      bio: currentUser.bio || '',
      country: currentUser.country || 'مصر',
      countryFlag: currentUser.countryFlag || '🇪🇬',
      role: currentUser.role || 'member',
      coins: Number(currentUser.coins || 0),
      earningsEgp: Number(currentUser.earningsEgp || 0),
      earningsUsd: Number(currentUser.earningsUsd || 0),
      vipBadge: currentUser.vipBadge || '',
      frameStyle: currentUser.frameStyle || '',
      profileWallpaper: currentUser.profileWallpaper || '',
      fontPreference: currentUser.fontPreference || 'cairo',
      isOnline: true,
      status: currentUser.status || 'online',
      joinedAt: currentUser.joinedAt || '',
      gender: currentUser.gender || 'male',
      level: currentUser.level || 1,
      likesReceived: currentUser.likesReceived || 0,
      giftsReceivedCount: currentUser.giftsReceivedCount || 0,
      verified: Boolean(currentUser.verified),
    };

    const newRoom: Room = {
      id: `room_${Date.now()}`,
      title: title.trim(),
      description:
        description.trim() ||
        (isLiveAudio ? 'مجلس صوتي مباشر للتفاعل والمناقشات الحية' : 'غرفة دردشة كتابية وسريعة للأصدقاء'),
      subtext: isLiveAudio
        ? `بإدارة المضيف ${currentUser.name} • غرفة صوتية مباشرة 🎙️`
        : `بإدارة المضيف ${currentUser.name} • رسائل كتابية فقط`,
      category: isLiveAudio ? 'live_audio' : 'member_rooms',
      type: isLiveAudio ? 'live_audio' : 'text',
      roomType: isLiveAudio ? 'live_audio' : 'text_only',
      icon: icon,
      iconBg: isLiveAudio ? 'from-purple-700 to-indigo-800' : 'from-cyan-700 to-blue-800',
      activeUsers: 1,
      visitorsCount: '1',
      isLive: isLiveAudio,
      isLiveBroadcasting: isLiveAudio,
      isVoiceActive: isLiveAudio,
      accentGradient: isLiveAudio ? 'from-purple-600 via-indigo-600 to-amber-500' : 'from-cyan-500 via-blue-600 to-indigo-600',
      moderators: [currentUser.id],
      isPrivate: isPrivate,
      ownerId: currentUser.id,
      hostId: currentUser.id,
      raisedHandUserIds: [],
      speakers: isLiveAudio
        ? [
            { seatId: 1, user: hostSeatUser, isMuted: false, isTalking: true, isVideo: false },
            { seatId: 2, user: null, isMuted: false, isTalking: false, isVideo: false },
            { seatId: 3, user: null, isMuted: false, isTalking: false, isVideo: false },
            { seatId: 4, user: null, isMuted: false, isTalking: false, isVideo: false },
          ]
        : []
    };

    onCreateRoom(newRoom, roomCreationCost);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl"
      >
        
        {/* Header */}
        <div className="p-3.5 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] border-b border-purple-200/80 dark:border-amber-400/25 text-[#2A1747] dark:text-amber-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-white/80 dark:bg-white/15 border border-purple-200/80 dark:border-white/25 flex items-center justify-center text-lg backdrop-blur-xs">
              {roomMode === 'live_audio' ? '🎙️' : '✨'}
            </div>
            <div>
              <h3 className="text-sm font-black text-[#2A1747] dark:text-amber-50 flex items-center gap-1.5">
                {roomMode === 'live_audio' ? 'إنشاء غرفة صوتية مباشرة 🎙️' : 'إنشاء غرفة دردشة جديدة'}
              </h3>
              <p className="text-[11px] text-purple-800/80 dark:text-amber-200/80">
                {roomMode === 'live_audio'
                  ? 'مسرح متحدثين + طلب المايك (رفع اليد) + دردشة كتابية'
                  : 'دردشة سريعة ومريحة بالرسائل النصية'}
              </p>
            </div>
          </div>

          <button onClick={onClose} className="p-1.5 rounded-full text-[#2A1747] dark:text-amber-50 bg-white/80 hover:bg-white dark:bg-white/15 dark:hover:bg-white/25 border border-purple-200/80 dark:border-white/25 cursor-pointer backdrop-blur-xs">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-3.5 space-y-3">
          {/* Room Type Mode Selector */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setRoomMode('text_only')}
              className={`py-2 px-2 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                roomMode === 'text_only'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>دردشة كتابية</span>
            </button>
            <button
              type="button"
              onClick={() => setRoomMode('live_audio')}
              className={`py-2 px-2 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                roomMode === 'live_audio'
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>غرفة صوتية مباشرة 🎙️</span>
            </button>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          {/* Room Title */}
          <div>
            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">اسم الغرفة:</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: شات الصداقة والمحبة، سوالف ولاد البلد، قهوة مصر..."
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">نبذة وموضوع المحادثة:</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="وصف مختصر لموضوع المجلس..."
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Room Icon selection */}
          <div>
            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">أيقونة الغرفة:</label>
            <div className="grid grid-cols-5 gap-1.5 max-h-28 overflow-y-auto p-1 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
              {iconOptions.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setIcon(item.icon)}
                  className={`p-1.5 rounded-lg text-lg border transition-all flex items-center justify-center cursor-pointer ${
                    icon === item.icon
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 scale-105 shadow-sm'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                  title={item.name}
                >
                  {item.icon}
                </button>
              ))}
            </div>
          </div>

          {/* Privacy Option */}
          <div className="space-y-2 pt-1">
            <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-500" />
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">غرفة خاصة مشفرة</span>
                    {isFirstFreeRoom && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-black">
                        مشمولة في غرفتك الأولى مجاناً ✨
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">دخول الغرفة بدعوة خاصة للمقربين</span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
              />
            </label>
          </div>

          {/* Cost Notice */}
          {roomCreationCost > 0 ? (
            <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200 flex items-center justify-between font-bold">
              <span>رسوم الغرفة الإضافية: {roomCreationCost} كوينز</span>
              <span>رصيدك: {currentUser.coins} 🪙</span>
            </div>
          ) : (
            <div className="text-[10.5px] text-emerald-600 dark:text-emerald-400 text-center font-bold">
              ✨ أول غرفة تنشئها مجانية تماماً (0 كوينز) — أي غرفة بعد ذلك بـ 50 كوينز
            </div>
          )}

          {/* Submit Button */}
          <div className="pt-1">
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-indigo-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{roomCreationCost > 0 ? `إنشاء الغرفة (${roomCreationCost} كوينز)` : 'إنشاء الغرفة مجاناً'}</span>
            </button>
          </div>
        </form>

      </div>
    </div>
  );
};
