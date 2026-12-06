import { User, UserRole } from '../types/chat';

export type OfferType = 'standard' | 'early_renewal' | 'three_months' | 'upgrade_diff';

export interface RankLimitProfile {
  role: UserRole;
  name: string;
  priceEgp: number;
  earlyRenewalEgp: number;
  threeMonthBundleEgp: number;
  maxPublicMessagesPerDay: number;
  maxDmMessages: number;
  canSendImages: boolean;
  canSendVideo: boolean;
  canEnterVipRooms: boolean;
  hasLudoPriority: boolean;
  canEnterAnyRoom: boolean;
  bonusCoins: number;
  perksSummary: string[];
}

export const RANK_HIERARCHY_ORDER: UserRole[] = [
  'guest',
  'member',
  'vip_bronze',
  'vip_silver',
  'vip_gold',
  'vip_diamond',
];

export const RANK_LIMITS: Record<string, RankLimitProfile> = {
  guest: {
    role: 'guest',
    name: 'زائر',
    priceEgp: 0,
    earlyRenewalEgp: 0,
    threeMonthBundleEgp: 0,
    maxPublicMessagesPerDay: 20,
    maxDmMessages: 0,
    canSendImages: false,
    canSendVideo: false,
    canEnterVipRooms: false,
    hasLudoPriority: false,
    canEnterAnyRoom: false,
    bonusCoins: 0,
    perksSummary: ['بحد أقصى 20 رسالة في الغرف العامة يومياً', 'مشاهدة الغرف والمنتدى والقصص'],
  },
  member: {
    role: 'member',
    name: 'زائر (مسجل بجوجل)',
    priceEgp: 0,
    earlyRenewalEgp: 0,
    threeMonthBundleEgp: 0,
    maxPublicMessagesPerDay: 20,
    maxDmMessages: 20, // 20 DMs in first 24h / free trial rules apply
    canSendImages: false,
    canSendVideo: false,
    canEnterVipRooms: false,
    hasLudoPriority: false,
    canEnterAnyRoom: false,
    bonusCoins: 0,
    perksSummary: ['تجربة مجانية أول مرة لجميع الميزات', 'بحد أقصى 20 رسالة عامة يومياً'],
  },
  vip_bronze: {
    role: 'vip_bronze',
    name: 'برونزي',
    priceEgp: 50,
    earlyRenewalEgp: 40,
    threeMonthBundleEgp: 100,
    maxPublicMessagesPerDay: 80,
    maxDmMessages: 20,
    canSendImages: true,
    canSendVideo: false,
    canEnterVipRooms: false,
    hasLudoPriority: false,
    canEnterAnyRoom: false,
    bonusCoins: 1000,
    perksSummary: [
      'حد أقصى 80 رسالة عامة يومياً',
      'إرسال الصور في الشات والخاص',
      'إرسال حتى 20 رسالة خاصة يومياً',
      '+1,000 كوينز هدية فورية',
      'لون اسم برونزي مميز وإطار برونزي',
    ],
  },
  vip_silver: {
    role: 'vip_silver',
    name: 'فضي',
    priceEgp: 100,
    earlyRenewalEgp: 80,
    threeMonthBundleEgp: 200,
    maxPublicMessagesPerDay: 150,
    maxDmMessages: 50,
    canSendImages: true,
    canSendVideo: true,
    canEnterVipRooms: true,
    hasLudoPriority: false,
    canEnterAnyRoom: false,
    bonusCoins: 3000,
    perksSummary: [
      'حد أقصى 150 رسالة عامة يومياً',
      'إرسال صور وفيديو بحرية',
      'إرسال حتى 50 رسالة خاصة يومياً',
      'دخول غرف VIP الخاصة',
      '+3,000 كوينز هدية فورية',
    ],
  },
  vip_gold: {
    role: 'vip_gold',
    name: 'ذهبي',
    priceEgp: 350,
    earlyRenewalEgp: 280,
    threeMonthBundleEgp: 700,
    maxPublicMessagesPerDay: 300,
    maxDmMessages: 150,
    canSendImages: true,
    canSendVideo: true,
    canEnterVipRooms: true,
    hasLudoPriority: true,
    canEnterAnyRoom: false,
    bonusCoins: 10000,
    perksSummary: [
      'حد أقصى 300 رسالة عامة يومياً',
      'إرسال حتى 150 رسالة خاصة يومياً',
      'تاج ذهبي مميز وأولوية في اللودو',
      'إرسال صور وفيديو ودخول غرف VIP',
      '+10,000 كوينز هدية فورية',
    ],
  },
  vip_diamond: {
    role: 'vip_diamond',
    name: 'ماسي',
    priceEgp: 800,
    earlyRenewalEgp: 640,
    threeMonthBundleEgp: 1600,
    maxPublicMessagesPerDay: Infinity,
    maxDmMessages: Infinity,
    canSendImages: true,
    canSendVideo: true,
    canEnterVipRooms: true,
    hasLudoPriority: true,
    canEnterAnyRoom: true,
    bonusCoins: 25000,
    perksSummary: [
      'رسائل عامة وخاصة غير محدودة',
      'جميع الميزات والصور والفيديو والمكالمات',
      'تاج ماسي + اسم مضيء ومتحرك',
      'دخول أي غرفة بدون قيود + أولوية لودو',
      '+25,000 كوينز هدية فورية',
    ],
  },
};

export function getRankLimits(user?: Partial<User> | null): RankLimitProfile {
  if (!user) return RANK_LIMITS.guest;
  if (user.role === 'owner' || user.role === 'super_admin' || user.role === 'admin') {
    return {
      ...RANK_LIMITS.vip_diamond,
      role: user.role,
      name: user.role === 'owner' ? 'المالك' : 'الإدارة',
    };
  }
  return RANK_LIMITS[String(user.role || 'guest')] || RANK_LIMITS.guest;
}

export function getOfferPricing(
  targetRole: string,
  offerType: OfferType,
  currentUser?: Partial<User> | null
): {
  priceEgp: number;
  durationDays: number;
  label: string;
  eligible: boolean;
  reason?: string;
} {
  const target = RANK_LIMITS[targetRole];
  if (!target || target.priceEgp <= 0) {
    return { priceEgp: 0, durationDays: 30, label: 'مجاني', eligible: false };
  }

  if (offerType === 'early_renewal') {
    return {
      priceEgp: target.earlyRenewalEgp,
      durationDays: 30,
      label: 'تجديد مبكر (-20%)',
      eligible: true,
    };
  }

  if (offerType === 'three_months') {
    return {
      priceEgp: target.threeMonthBundleEgp,
      durationDays: 90,
      label: 'باقة 3 شهور (الشهر الثالث مجاناً)',
      eligible: true,
    };
  }

  if (offerType === 'upgrade_diff') {
    const currentRole = String(currentUser?.role || 'guest');
    const currentLimit = RANK_LIMITS[currentRole];
    const currentIdx = RANK_HIERARCHY_ORDER.indexOf(currentRole as UserRole);
    const targetIdx = RANK_HIERARCHY_ORDER.indexOf(targetRole as UserRole);
    if (!currentLimit || currentLimit.priceEgp <= 0 || targetIdx <= currentIdx) {
      return {
        priceEgp: target.priceEgp,
        durationDays: 30,
        label: 'ترقية بفرق السعر (متاح للترقية من رتبة مدفوعة أقل)',
        eligible: false,
        reason: 'متاح فقط للترقية من رتبتك الحالية إلى رتبة أعلى',
      };
    }
    const diff = Math.max(0, target.priceEgp - currentLimit.priceEgp);
    return {
      priceEgp: diff,
      durationDays: 30,
      label: `فرق السعر فقط (${currentLimit.name} ← ${target.name})`,
      eligible: true,
    };
  }

  return {
    priceEgp: target.priceEgp,
    durationDays: 30,
    label: 'اشتراك 30 يوم',
    eligible: true,
  };
}

function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getDailyCounter(userId: string, kind: 'public_msgs' | 'dm_msgs'): number {
  if (typeof window === 'undefined' || !userId) return 0;
  try {
    const key = `shat_masr_daily_${kind}_${userId}`;
    const raw = localStorage.getItem(key);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    if (parsed.dateKey !== getTodayKey()) return 0;
    return Number(parsed.count) || 0;
  } catch {
    return 0;
  }
}

export function incrementDailyCounter(userId: string, kind: 'public_msgs' | 'dm_msgs'): number {
  if (typeof window === 'undefined' || !userId) return 0;
  try {
    const key = `shat_masr_daily_${kind}_${userId}`;
    const dateKey = getTodayKey();
    const current = getDailyCounter(userId, kind);
    const next = current + 1;
    localStorage.setItem(key, JSON.stringify({ dateKey, count: next }));
    return next;
  } catch {
    return 0;
  }
}
