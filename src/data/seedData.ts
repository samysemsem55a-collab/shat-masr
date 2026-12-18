import { Room, GiftItem, VipTier, TriviaQuestion, LeaderboardEntry, User } from '../types/chat';
import avatarBoy1 from '../assets/images/avatar_boy_1_1795871978476.jpg';
import avatarGirl1 from '../assets/images/avatar_girl_1_1795871979141.jpg';

export const BOYS_AVATAR_PRESETS = [
  { id: 'boy_1', url: avatarBoy1 },
];

export const GIRLS_AVATAR_PRESETS = [
  { id: 'girl_1', url: avatarGirl1 },
];

export function getDefaultAvatarForGender(gender: 'male' | 'female' = 'male', _seed: string = 'default'): string {
  return gender === 'female' ? avatarGirl1 : avatarBoy1;
}

export function sanitizeUserForStorage<T extends Partial<User>>(user: T): T {
  if (!user || typeof user !== 'object') return user;
  const copy: any = { ...user };
  const mediaFields = [
    'avatar',
    'profileBanner',
    'profileWallpaper',
    'chatWallpaper',
    'favoriteMusicUrl',
    'googlePhotoURL',
  ];
  for (const field of mediaFields) {
    const val = copy[field];
    if (typeof val === 'string' && val.startsWith('data:') && val.length > 2000) {
      copy[field] = '';
    }
  }
  return copy as T;
}

export function saveCompactUserToStorage(user: User, storageKey: string = 'arab_chat_user'): void {
  if (typeof window === 'undefined' || !user) return;
  try {
    const compact = sanitizeUserForStorage(user);
    localStorage.setItem(storageKey, JSON.stringify(compact));
  } catch {
    try {
      const minimal: Partial<User> = {
        id: user.id,
        name: user.name,
        username: user.username,
        role: user.role,
        authProvider: user.authProvider,
        isGuest: user.isGuest,
        gender: user.gender,
        age: user.age,
        email: user.email,
        vipBadge: user.vipBadge,
        hasCustomName: user.hasCustomName,
        hasCustomAvatar: user.hasCustomAvatar,
      };
      localStorage.setItem(storageKey, JSON.stringify(minimal));
    } catch {}
  }
}

export function isLegacyDicebearAvatar(url?: string): boolean {
  return Boolean(url && url.includes('api.dicebear.com'));
}

export interface BadgeDefinition {
  id: string;
  name: string;
  icon: string;
  description: string;
  color: string;
}

export const BADGES_CATALOG: BadgeDefinition[] = [
  { id: 'most_active', name: 'أكثر الأعضاء نشاطاً', icon: '🔥', description: 'وسام التفاعل الأسبوعي الأكثر تميزاً', color: 'from-amber-500 to-orange-600' },
  { id: 'best_host', name: 'أفضل مذيع', icon: '🎙️', description: 'وسام الإلقاء الصوتي وإدارة البثوث', color: 'from-purple-500 to-indigo-600' },
  { id: 'pro_member', name: 'المحترف', icon: '🏆', description: 'وسام العضو المحترف Pro في شات العرب', color: 'from-cyan-400 to-blue-600' },
  { id: 'top_gifter', name: 'أكثر الهدايا', icon: '🎁', description: 'أرسل هدايا فاخرة للمتحدثين والمجالس', color: 'from-pink-500 to-rose-600' },
  { id: 'active_member', name: 'عضو نشط', icon: '⚡', description: 'عضو دائم التواجد والتفاعل والمشاركة', color: 'from-amber-400 to-orange-500' },
  { id: 'diamond_voice', name: 'صوت ماسي', icon: '💎', description: 'مشارك مميز على منصات المايك والبث', color: 'from-cyan-400 to-blue-600' },
  { id: 'distinguished_host', name: 'مضيف متميز', icon: '👑', description: 'مضيف مجلس عربي راقي وناجح', color: 'from-purple-500 to-indigo-600' },
];

export const CURRENT_USER: User = {
  id: 'usr_me',
  name: '',
  username: '',
  avatar: avatarBoy1,
  bio: 'زائر في شات مصر والعرب 🇪🇬',
  country: 'مصر',
  countryFlag: '🇪🇬',
  role: 'guest',
  authProvider: 'guest',
  isGuest: true,
  roomsCreatedCount: 0,
  coins: 100,
  earningsEgp: 0,
  earningsUsd: 0,
  vipBadge: '',
  badges: [],
  ratingPoints: 0,
  frameStyle: 'border-slate-700',
  profileWallpaper: '',
  fontPreference: 'cairo',
  isOnline: true,
  status: 'online',
  joinedAt: new Date().toISOString().split('T')[0],
  gender: 'male',
  age: undefined,
  level: 1,
  likesReceived: 0,
  giftsReceivedCount: 0
};

export const PRIMARY_OWNER_EMAIL = 'samielsayed555@gmail.com';
export const PRIMARY_OWNER_USERNAME = 'samielsayed555';

export function isUserAdminOrOwner(user?: (User & { email?: string }) | null): boolean {
  if (!user) return false;

  const userEmail = (user.email || '').toLowerCase().trim();
  if (userEmail === PRIMARY_OWNER_EMAIL.toLowerCase()) return true;
  // Admins receive moderation tools, but never inherit owner-only controls.
  if (user.role === 'admin') return true;
  if (userEmail) return false;

  if (typeof window !== 'undefined' && user.role === 'owner') {
    const savedEmail = (localStorage.getItem('arab_chat_auth_email') || '').toLowerCase().trim();
    if (savedEmail === PRIMARY_OWNER_EMAIL.toLowerCase()) {
      return true;
    }
  }

  return false;
}

export function isVerifiedPrimaryOwner(
  user?: (User & { email?: string }) | null,
  authUser?: { uid?: string; email?: string | null; emailVerified?: boolean } | null
): boolean {
  if (!user || !authUser) return false;
  const authEmail = (authUser.email || '').toLowerCase().trim();
  const profileEmail = (user.email || '').toLowerCase().trim();
  if (authEmail !== PRIMARY_OWNER_EMAIL.toLowerCase()) return false;
  if (authUser.emailVerified === false) return false;
  if (profileEmail && profileEmail !== PRIMARY_OWNER_EMAIL.toLowerCase()) return false;
  if (authUser.uid && user.id && authUser.uid !== user.id) return false;
  return true;
}

export function hasCompletedMandatoryProfile(user?: Partial<User> | null): boolean {
  if (!user) return false;
  if (isUserAdminOrOwner(user as User)) return true;
  if (user.email || user.isEmailVerified || user.isPhoneVerified || user.authProvider === 'google') return true;

  const trimmedName = (user.name || '').trim();
  const hasRealName = Boolean(trimmedName) && trimmedName.length >= 2 && !trimmedName.startsWith('زائر_') && trimmedName !== 'ضيف عربي';
  const hasValidAge = typeof user.age === 'number' && !isNaN(user.age) && user.age >= 13 && user.age <= 99;
  const hasValidGender = user.gender === 'male' || user.gender === 'female';

  if (typeof window !== 'undefined') {
    const hasEntered = Boolean(
      localStorage.getItem('shat_masr_has_entered') || localStorage.getItem('arab_chat_has_entered')
    );
    if (hasEntered && Boolean(user.id) && hasRealName) return true;
  }

  return hasRealName && hasValidAge && hasValidGender;
}

/**
 * Determines whether a user is NOT verified via Google / Owner account
 * (ranks are strictly reserved for Google-signed-in users).
 */
export function isGuestUser(user?: Partial<User> | null): boolean {
  if (!user) return true;
  if (isUserAdminOrOwner(user as User)) return false;
  if (user.authProvider === 'google' || user.email || user.isEmailVerified) return false;
  return true;
}

export function getOrCreateUser(): User {
  if (typeof window === 'undefined') return CURRENT_USER;

  try {
    const urlParams = new URLSearchParams(window.location.search);
    const queryUser = urlParams.get('user') || urlParams.get('u');
    const queryName = urlParams.get('name');

    const idKey = queryUser ? `arab_chat_userId_${queryUser}` : 'arab_chat_userId';
    const userKey = queryUser ? `arab_chat_user_${queryUser}` : 'arab_chat_user';

    const saved = localStorage.getItem(userKey);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && parsed.id && parsed.id !== 'usr_me') {
          if (typeof parsed.name === 'string' && parsed.name.trim().startsWith('زائر_')) {
            parsed.name = '';
          }
          const hasGoogleAuth =
            isUserAdminOrOwner(parsed) ||
            parsed.authProvider === 'google' ||
            Boolean(parsed.email || parsed.isEmailVerified || parsed.googleDisplayName);

          if (hasGoogleAuth) {
            parsed.authProvider = 'google';
            parsed.isGuest = false;
            const savedEmail = String(parsed.email || '').toLowerCase().trim();
            if (savedEmail === PRIMARY_OWNER_EMAIL.toLowerCase()) {
              parsed.role = 'owner';
            } else if (parsed.role !== 'admin' && (!parsed.role || parsed.role === 'guest' || parsed.role === 'owner')) {
              parsed.role = 'member';
            }
          } else {
            // Non-Google sessions are strictly restricted to guest ("زائر") rank
            parsed.authProvider = 'guest';
            parsed.isGuest = true;
            parsed.role = 'guest';
            parsed.vipBadge = '';
            if (Array.isArray(parsed.badges)) {
              parsed.badges = parsed.badges.filter((b: string) => !String(b).includes('VIP'));
            }
          }

          localStorage.setItem(idKey, parsed.id);
          if (queryName && parsed.name !== queryName) {
            parsed.name = queryName;
            saveCompactUserToStorage(parsed, userKey);
          }
          if (!parsed.avatar || isLegacyDicebearAvatar(parsed.avatar)) {
            parsed.avatar = getDefaultAvatarForGender(parsed.gender === 'female' ? 'female' : 'male', parsed.id);
          }
          return parsed;
        }
      } catch {}
    }

    let savedId = localStorage.getItem(idKey);
    if (!savedId || savedId.startsWith('guest_')) {
      savedId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      localStorage.setItem(idKey, savedId);
    }

    return {
      ...CURRENT_USER,
      id: savedId,
      name: queryName || '',
      username: `guest_${savedId.slice(-4)}`,
      role: 'guest',
      authProvider: 'guest',
      isGuest: true,
      roomsCreatedCount: 0,
      vipBadge: '',
      badges: [],
      avatar: getDefaultAvatarForGender('male', savedId),
      coins: 100,
    };
  } catch {
    return { ...CURRENT_USER, role: 'guest', authProvider: 'guest', isGuest: true };
  }
}

// Rooms definitions: Start with 0 active users and 0 visitors (dynamically calculated)
export const INITIAL_ROOMS: Room[] = [
  {
    id: 'room_egypt',
    title: 'غرفة مصر 1 🇪🇬',
    description: 'ملتقى شباب وبنات مصر - إسكندرية، القاهرة، الصعيد والقناة',
    subtext: 'دردشة كتابية، ضحك وفرفشة، ونقاشات ممتعة مع ولاد البلد وأحلى صحبة',
    category: 'egypt',
    type: 'text',
    roomType: 'text_only',
    icon: '🇪🇬',
    iconBg: 'from-emerald-500 via-teal-600 to-cyan-600',
    activeUsers: 0,
    visitorsCount: '0',
    isLive: false,
    isVoiceActive: false,
    accentGradient: 'from-emerald-500 via-teal-600 to-cyan-600',
    moderators: [],
    ownerId: '',
    hostId: '',
    speakers: [],
    cameraAllowedUserIds: []
  },
  {
    id: 'room_egypt2',
    title: 'غرفة مصر 2 🇪🇬',
    description: 'ملتقى الأصدقاء والصحبة الحلوة - دردشة حية لشباب وبنات مصر',
    subtext: 'سوالف وضحك وفرفشة مع ولاد البلد في الغرفة الثانية',
    category: 'egypt',
    type: 'text',
    roomType: 'text_only',
    icon: '🇪🇬',
    iconBg: 'from-sky-500 via-blue-600 to-indigo-600',
    activeUsers: 0,
    visitorsCount: '0',
    isLive: false,
    isVoiceActive: false,
    accentGradient: 'from-sky-500 via-blue-600 to-indigo-600',
    moderators: [],
    ownerId: '',
    hostId: '',
    speakers: [],
    cameraAllowedUserIds: []
  }
];

// ZERO FAKE MESSAGES: Start empty!
export const INITIAL_MESSAGES: Record<string, import('../types/chat').Message[]> = {};

export const RADIO_STATIONS: import('../types/chat').RadioStation[] = [
  {
    id: 'rad_om_kalthoum',
    name: 'إذاعة كوكب الشرق أم كلثوم',
    artist: 'سيدة الغناء العربي',
    category: 'طرب كلاسيكي',
    icon: '🎙️',
    description: 'أروع روائع الست: إنت عمري، الأطلال، سيرة الحب، ألف ليلة وليلة',
    streamUrl: 'https://stream.zeno.fm/4wv912y0zrhvv'
  },
  {
    id: 'rad_fairouz',
    name: 'إذاعة فيروزيات الصباح',
    artist: 'جارة القمر فيروز',
    category: 'طرب شامي',
    icon: '☕',
    description: 'نسمات الصباح: سهر الليالي، حبيتك بالصيف، كيفك إنت، نسم علينا الهوى',
    streamUrl: 'https://stream.zeno.fm/f3wvbbq0zrhvv'
  },
  {
    id: 'rad_quran_cairo',
    name: 'إذاعة القرآن الكريم من القاهرة',
    artist: 'كبار قراء مصر والعالم الإسلامي',
    category: 'تلاوات خاشعة',
    icon: '🕌',
    description: 'تلاوات خاشعة للشيخ عبد الباسط، المنشاوي، الحصري، ومصطفى إسماعيل',
    streamUrl: 'https://stream.zeno.fm/0r0xa792kwzuv'
  },
  {
    id: 'rad_oud_tarab',
    name: 'إذاعة العود والطرب الأصيل',
    artist: 'فريد الأطرش ومحمد عبد الوهاب',
    category: 'تقاسيم وعود',
    icon: '🪕',
    description: 'تقاسيم عود هادئة وموشحات أندلسية وألحان الخلود',
    streamUrl: 'https://stream.zeno.fm/tarab'
  }
];

export const LUXURY_GIFTS: GiftItem[] = [
  { id: 'gift_rose', name: 'وردة', icon: '🌹', cost: 10, animation: 'rose', category: 'luxury', giftTag: 'economy', effectType: 'roses', bannerText: 'أهدى وردة أنيقة تعبيراً عن الود!' },
  { id: 'gift_heart', name: 'قلب', icon: '❤️', cost: 20, animation: 'diamond', category: 'luxury', giftTag: 'romantic', effectType: 'hearts', bannerText: 'أرسل قلباً دافئاً مليئاً بالمحبة!' },
  { id: 'gift_plane', name: 'طيارة', icon: '✈️', cost: 50, animation: 'rocket', category: 'interactive', giftTag: 'interactive', effectType: 'fireworks', bannerText: 'حلّق بالطائرة السريعة في سماء الغرفة!' },
  { id: 'gift_rocket', name: 'صاروخ', icon: '🚀', cost: 100, animation: 'rocket', category: 'interactive', giftTag: 'interactive', effectType: 'fireworks', bannerText: 'أطلق الصاروخ الذهبي مع ألعاب نارية!' },
  { id: 'gift_crown', name: 'تاج', icon: '👑', cost: 200, animation: 'crown', category: 'luxury', giftTag: 'royal', effectType: 'gold_rain', bannerText: 'توّج صديقه بتاج العز والملوك!' },
  { id: 'gift_car', name: 'عربية', icon: '🏎️', cost: 500, animation: 'car', category: 'interactive', giftTag: 'royal', effectType: 'fireworks', bannerText: 'انطلق بأفخم عربية سبورت وسط احتفال ضخم!' }
];

export const QUICK_PHRASES = [
  'السلام عليكم ورحمة الله وبركاته 🌹',
  'مساء الخير والورد والياسمين ✨',
  'منورين المجلس جميعاً يا هلا وغلا 👋',
  'أهلاً وسهلاً بك نورت الغرفة 👑',
  'اللهم صل وسلم وبارك على نبينا محمد 🤍',
  'صوتكم واضح وما شاء الله تبارك الله 🎙️',
  'تحياتي لكل الحضور المحترمين 🌟',
  'تسلم يا ذوق على الكلام الراقي 💫'
];

export const AVATAR_PRESETS = [
  { id: 'av_boy_1', url: avatarBoy1, label: '' },
  { id: 'av_girl_1', url: avatarGirl1, label: '' },
];

// VIP Tiers (Monthly 30-day cycle + Early Renewal -20% + 3-Month Bundle + Upgrade Diff):
// برونزي (50 ج) +1000 | فضي (100 ج) +3000 | ذهبي (350 ج) +10000 | ماسي (800 ج) +25000
export const VIP_TIERS: VipTier[] = [
  {
    id: 'vip_bronze',
    name: 'برونزي VIP',
    badge: '🥉 برونزي VIP',
    tagline: 'انطلاقة التميز + 80 رسالة عامة و20 خاصة',
    priceEgp: 50,
    priceUsd: 1.05,
    coinsBonus: 1000,
    durationDays: 30,
    gradient: 'from-amber-700 to-orange-800',
    badgeBg: 'bg-amber-800 text-amber-100 border-amber-500',
    perks: [
      'حد أقصى 80 رسالة في الغرف العامة يومياً',
      'إرسال الصور + 20 رسالة خاصة يومياً',
      'رصيد هدية فورية +1,000 كوينز',
      'لون اسم برونزي وإطار برونزي مميز'
    ]
  },
  {
    id: 'vip_silver',
    name: 'فضي VIP',
    badge: '🥈 فضي VIP',
    tagline: 'صور وفيديو ودخول غرف VIP الخاصة',
    priceEgp: 100,
    priceUsd: 2.1,
    coinsBonus: 3000,
    durationDays: 30,
    gradient: 'from-slate-500 to-slate-700',
    badgeBg: 'bg-slate-700 text-slate-100 border-slate-400',
    perks: [
      'حد أقصى 150 رسالة عامة و50 رسالة خاصة يومياً',
      'إرسال الصور والفيديو بحرية',
      'دخول غرف VIP الخاصة',
      'رصيد هدية فورية +3,000 كوينز'
    ]
  },
  {
    id: 'vip_gold',
    name: 'ذهبي VIP',
    badge: '👑 ذهبي VIP',
    tagline: 'تاج ذهبي وأولوية في اللودو',
    priceEgp: 350,
    priceUsd: 7.35,
    coinsBonus: 10000,
    durationDays: 30,
    gradient: 'from-amber-500 via-yellow-500 to-emerald-600',
    badgeBg: 'bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 border-amber-300',
    perks: [
      'حد أقصى 300 رسالة عامة و150 رسالة خاصة يومياً',
      'تاج ذهبي لامع وأولوية في لعبة اللودو',
      'إرسال الصور والفيديو ودخول غرف VIP',
      'رصيد هدية فورية +10,000 كوينز'
    ]
  },
  {
    id: 'vip_diamond',
    name: 'ماسي VIP',
    badge: '💎 ماسي VIP',
    tagline: 'رسائل غير محدودة واسم مضيء وتاج ماسي',
    priceEgp: 800,
    priceUsd: 16.8,
    coinsBonus: 25000,
    durationDays: 30,
    gradient: 'from-cyan-500 via-sky-600 to-purple-700',
    badgeBg: 'bg-gradient-to-r from-cyan-400 via-sky-500 to-indigo-600 text-white font-extrabold border-cyan-200',
    perks: [
      'رسائل عامة وخاصة غير محدودة + كل الميزات',
      'تاج ماسي فاخر واسم مضيء ومتحرك',
      'دخول أي غرفة بدون قيود + أولوية اللودو',
      'رصيد ضخم هدية فورية +25,000 كوينز'
    ]
  }
];

// Trivia Contest Questions - strictly 10 coins reward each!
export const TRIVIA_QUESTIONS: TriviaQuestion[] = [
  {
    id: 'q1',
    question: 'ما هي عاصمة جمهورية مصر العربية وأكبر مدنها سكاناً؟',
    category: 'جغرافيا وتاريخ',
    options: ['الإسكندرية', 'القاهرة', 'الجيزة', 'أسوان'],
    correctIndex: 1,
    explanation: 'القاهرة هي العاصمة وأكبر مدن مصر، وتُعرف بمدينة الألف مئذنة.',
    coinsReward: 10
  },
  {
    id: 'q2',
    question: 'أي من المعالم الأثرية التالية يعد من عجائب الدنيا السبع القديمة التي ما زالت قائمة؟',
    category: 'آثار وتراث',
    options: ['حدائق بابل المعلقة', 'منارة الإسكندرية', 'الهرم الأكبر (خوفو)', 'تمثال رودس'],
    correctIndex: 2,
    explanation: 'هرم خوفو بالجيزة هو الأعجوبة الوحيدة الباقية من عجائب الدنيا السبع القديمة.',
    coinsReward: 10
  },
  {
    id: 'q3',
    question: 'من هو الشاعر العربي الملقب بـ "أمير الشعراء"؟',
    category: 'أدب وشعر',
    options: ['حافظ إبراهيم', 'أحمد شوقي', 'المتنبي', 'إيليا أبو ماضي'],
    correctIndex: 1,
    explanation: 'أحمد شوقي هو الشاعر المصري الذي بويع بإمارة الشعر عام 1927.',
    coinsReward: 10
  },
  {
    id: 'q4',
    question: 'ما هو أطول أنهار العالم والذي يمر بعدة دول أفريقية منها مصر والسودان؟',
    category: 'جغرافيا طبيعية',
    options: ['نهر الأمازون', 'نهر الدانوب', 'نهر النيل', 'نهر الفرات'],
    correctIndex: 2,
    explanation: 'نهر النيل هو شريان الحياة وأطول نهر في العالم بطول يقارب 6,650 كم.',
    coinsReward: 10
  },
  {
    id: 'q5',
    question: 'كم عدد سور القرآن الكريم؟',
    category: 'إسلاميات',
    options: ['110 سورة', '114 سورة', '120 سورة', '112 سورة'],
    correctIndex: 1,
    explanation: 'يتكون القرآن الكريم من 114 سورة، تبدأ بسورة الفاتحة وتنتهي بسورة الناس.',
    coinsReward: 10
  }
];

export const LEADERBOARD_USERS: LeaderboardEntry[] = [];
