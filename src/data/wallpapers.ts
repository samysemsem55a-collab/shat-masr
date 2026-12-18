import { ChatWallpaper } from '../types/chat';

const DEFAULT_ILLUSTRATED_PATTERN_SVG = encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180' viewBox='0 0 180 180' fill='none'>
    <g stroke='#1e40af' stroke-opacity='0.12' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'>
      <rect x='14' y='16' width='26' height='18' rx='6'/>
      <path d='M20 34l-3 6 8-6'/>
      <circle cx='22' cy='25' r='1.4' fill='#1e40af' fill-opacity='0.12'/>
      <circle cx='27' cy='25' r='1.4' fill='#1e40af' fill-opacity='0.12'/>
      <circle cx='32' cy='25' r='1.4' fill='#1e40af' fill-opacity='0.12'/>
      <path d='M90 14l4 8 9 1-6.5 6 1.5 9-8-4.5-8 4.5 1.5-9-6.5-6 9-1z'/>
      <path d='M138 28c0-6 5-10 10-10s10 4 10 10c0 8-10 14-10 14s-10-6-10-14z'/>
      <rect x='18' y='74' width='24' height='24' rx='5'/>
      <circle cx='25' cy='81' r='2' fill='#1e40af' fill-opacity='0.12'/>
      <circle cx='35' cy='81' r='2' fill='#1e40af' fill-opacity='0.12'/>
      <circle cx='30' cy='86' r='2' fill='#1e40af' fill-opacity='0.12'/>
      <circle cx='25' cy='91' r='2' fill='#1e40af' fill-opacity='0.12'/>
      <circle cx='35' cy='91' r='2' fill='#1e40af' fill-opacity='0.12'/>
      <path d='M78 88l14-24 14 24z'/>
      <path d='M96 88l10-16 10 16z'/>
      <path d='M140 72c4 0 7 3 7 7s-3 7-7 7c-2 0-4-1-5-2 4 0 6-2 6-5s-2-5-6-5c1-1 3-2 5-2z'/>
      <path d='M22 134l4 8 8 1-6 6 1 8-7-4-7 4 1-8-6-6 8-1z'/>
      <rect x='74' y='128' width='30' height='20' rx='7'/>
      <path d='M98 148l4 6-8-6'/>
      <path d='M136 130l6 10h12l6-10-7 4-5-6-5 6z'/>
      <rect x='138' y='142' width='20' height='4' rx='2'/>
    </g>
    <g fill='#0284c7' fill-opacity='0.09'>
      <circle cx='62' cy='48' r='2.2'/>
      <circle cx='120' cy='58' r='1.8'/>
      <circle cx='58' cy='112' r='2'/>
      <circle cx='124' cy='114' r='2.2'/>
      <circle cx='164' cy='102' r='1.8'/>
    </g>
  </svg>`
);

// Default crisp illustrated wallpaper + exact 5 custom wallpapers
export const CHAT_WALLPAPERS: ChatWallpaper[] = [
  {
    id: 'wp_clean_default',
    name: 'الافتراضي المصور ✨',
    description: 'خلفية افتراضية بنقوش رسومية واضحة ومتناسقة تمنحك راحة ووضوحاً مثالياً في قراءة الرسائل.',
    thumbnail: '✨',
    style: {
      backgroundColor: '#eef4fb',
      backgroundImage: `url("data:image/svg+xml,${DEFAULT_ILLUSTRATED_PATTERN_SVG}")`,
      backgroundSize: '180px 180px',
      backgroundRepeat: 'repeat',
    },
    priceCoins: 0,
    isPremium: false,
    tag: 'الافتراضي الواضح',
  },
  {
    id: 'wp_white_gold_doodle',
    name: 'نقوش ذهبية فاخرة 👑',
    description: 'خلفية بيضاء راقية برسومات ونقوش ذهبية هادئة ومريحة للعين.',
    thumbnail: '👑',
    style: {
      backgroundColor: '#fffdf7',
      backgroundImage: "url('/assets/wallpapers/chat_doodle_gold.svg')",
      backgroundSize: '230px 230px',
      backgroundRepeat: 'repeat',
    },
    priceCoins: 0,
    isPremium: false,
    tag: 'رسومات شات',
  },
  {
    id: 'wp_nature_nile_sunset',
    name: 'غروب النيل الساحر 🌅',
    description: 'منظر طبيعي خلاب لغروب الشمس الذهبي على ضفاف نهر النيل.',
    thumbnail: '🌅',
    style: {
      backgroundImage:
        "linear-gradient(to bottom, rgba(15, 23, 42, 0.25), rgba(15, 23, 42, 0.48)), url('/assets/wallpapers/nature_nile_sunset.jpg')",
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    },
    priceCoins: 0,
    isPremium: false,
    tag: 'مناظر طبيعية 🌿',
  },
  {
    id: 'wp_nature_sea_alexandria',
    name: 'بحر الإسكندرية والشاطئ 🌊',
    description: 'مشهد طبيعي صافٍ لأمواج البحر الفيروزية وشاطئ الإسكندرية.',
    thumbnail: '🌊',
    style: {
      backgroundImage:
        "linear-gradient(to bottom, rgba(15, 23, 42, 0.20), rgba(15, 23, 42, 0.38)), url('/assets/wallpapers/sea_alexandria.jpg')",
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    },
    priceCoins: 0,
    isPremium: false,
    tag: 'مناظر طبيعية 🌊',
  },
  {
    id: 'wp_egypt_gold',
    name: 'الأهرامات وأبو الهول والنيل 🏺',
    description: 'خلفية أيقونية مستوحاة من حضارة مصر والأهرامات وأبو الهول ونهر النيل.',
    thumbnail: '🏺',
    style: {
      backgroundImage:
        "linear-gradient(to bottom, rgba(8, 12, 21, 0.38), rgba(8, 12, 21, 0.65)), url('/assets/wallpapers/egypt_chat_bg.jpg')",
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    },
    priceCoins: 0,
    isPremium: false,
    tag: 'معالم مصر',
  },
  {
    id: 'wp_cairo_night',
    name: 'ليالي الواحة والنجوم 🌌',
    description: 'أجواء ليلية ساحرة تحت السماء المرصعة بالنجوم وانعكاس القمر.',
    thumbnail: '🌌',
    style: {
      backgroundImage:
        "linear-gradient(to bottom, rgba(8, 12, 21, 0.35), rgba(8, 12, 21, 0.58)), url('/assets/wallpapers/nature_starry_oasis.jpg')",
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    },
    priceCoins: 150,
    isPremium: true,
    tag: 'أجواء ليلية VIP',
  },
];

export const DEFAULT_CHAT_WALLPAPER_ID = 'wp_clean_default';

export function getWallpaperStyleById(wallpaperId?: string): React.CSSProperties {
  if (!wallpaperId || wallpaperId === 'default' || wallpaperId === 'wp_clean_default') {
    return CHAT_WALLPAPERS[0].style;
  }
  const found = CHAT_WALLPAPERS.find((w) => w.id === wallpaperId);
  return found ? found.style : CHAT_WALLPAPERS[0].style;
}

export interface RoomBackgroundTheme {
  id: string;
  name: string;
  category: 'default' | 'nature' | 'scenic';
  previewLabel: string;
  style: React.CSSProperties;
  isDark?: boolean;
}

// Pure scenic & Egyptian natural landscapes — zero flat solid/gradient-only presets
export const ROOM_BACKGROUND_THEMES: RoomBackgroundTheme[] = [
  {
    id: 'default',
    name: 'الخلفية الرسمية الافتراضية',
    category: 'default',
    previewLabel: 'افتراضي',
    style: {},
    isDark: false,
  },
  {
    id: 'desert_owner_global',
    name: 'صحراء شات مصر 🏜️',
    category: 'scenic',
    previewLabel: 'صحراء • حصري للعام',
    style: {
      backgroundColor: '#b9783f',
      backgroundImage: [
        'linear-gradient(to bottom, rgba(18, 28, 45, 0.12) 0%, rgba(88, 48, 25, 0.18) 42%, rgba(65, 35, 18, 0.34) 100%)',
        'radial-gradient(ellipse 95% 42% at 18% 100%, #e7b66f 0%, #c98a4b 52%, transparent 54%)',
        'radial-gradient(ellipse 105% 48% at 82% 112%, #d99a55 0%, #a96536 55%, transparent 57%)',
        'linear-gradient(165deg, #e9b96f 0%, #d99550 46%, #8f542f 100%)',
      ].join(', '),
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    },
    isDark: true,
  },
  {
    id: 'nature_nile_sunset',
    name: 'غروب النيل الطبيعي 🌅',
    category: 'nature',
    previewLabel: 'طبيعة • غروب',
    style: {
      backgroundImage:
        "linear-gradient(to bottom, rgba(15, 23, 42, 0.35), rgba(15, 23, 42, 0.55)), url('/assets/wallpapers/nature_nile_sunset.jpg')",
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    },
    isDark: true,
  },
  {
    id: 'nature_sea_alexandria',
    name: 'بحر الإسكندرية والشاطئ 🌊',
    category: 'nature',
    previewLabel: 'طبيعة • بحر',
    style: {
      backgroundImage:
        "linear-gradient(to bottom, rgba(255, 255, 255, 0.30), rgba(224, 242, 254, 0.45)), url('/assets/wallpapers/sea_alexandria.jpg')",
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    },
    isDark: false,
  },
  {
    id: 'nature_clear_sky',
    name: 'السماء الصافية والغيوم ☁️',
    category: 'nature',
    previewLabel: 'طبيعة • سماء',
    style: {
      backgroundImage:
        "linear-gradient(to bottom, rgba(255, 255, 255, 0.38), rgba(239, 246, 255, 0.55)), url('/assets/wallpapers/nature_clear_sky.jpg')",
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    },
    isDark: false,
  },
  {
    id: 'nature_starry_oasis',
    name: 'سماء النجوم والواحة 🌌',
    category: 'nature',
    previewLabel: 'طبيعة • ليل',
    style: {
      backgroundImage:
        "linear-gradient(to bottom, rgba(8, 12, 21, 0.4), rgba(8, 12, 21, 0.62)), url('/assets/wallpapers/nature_starry_oasis.jpg')",
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    },
    isDark: true,
  },
  {
    id: 'scene_giza_pyramids',
    name: 'الأهرامات وأبو الهول والنيل 🏺',
    category: 'scenic',
    previewLabel: 'معلم • مصر',
    style: {
      backgroundImage:
        "linear-gradient(to bottom, rgba(8, 12, 21, 0.36), rgba(8, 12, 21, 0.60)), url('/assets/wallpapers/egypt_chat_bg.jpg')",
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    },
    isDark: true,
  },
  {
    id: 'scene_green_meadow',
    name: 'الحدائق والمروج الخضراء 🌿',
    category: 'scenic',
    previewLabel: 'طبيعة • مروج',
    style: {
      backgroundImage:
        "linear-gradient(to bottom, rgba(255, 255, 255, 0.32), rgba(236, 253, 245, 0.48)), url('/assets/wallpapers/nature_green_meadow.jpg')",
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    },
    isDark: false,
  },
];

export function getRoomBackgroundThemeById(themeId?: string): RoomBackgroundTheme | undefined {
  if (!themeId || themeId === 'default') return undefined;
  return ROOM_BACKGROUND_THEMES.find((t) => t.id === themeId);
}

export interface NotificationBgPreset {
  id: string;
  name: string;
  badge: string;
  background: string;
  borderColor: string;
  textColor: string;
  dotColor: string;
  shimmerColor: string;
  previewSwatch: string;
  isDark?: boolean;
}

export const DEFAULT_NOTIFICATION_BG_PRESET_ID = 'notif_amber_cream';
export const NIGHT_DEFAULT_NOTIFICATION_BG_PRESET_ID = 'notif_midnight_sapphire';

export function getDefaultNotificationBgPresetIdForTime(date: Date = new Date()): string {
  const hour = date.getHours();
  return hour >= 6 && hour < 18
    ? DEFAULT_NOTIFICATION_BG_PRESET_ID
    : NIGHT_DEFAULT_NOTIFICATION_BG_PRESET_ID;
}

// Exactly 6 curated high-contrast notification background presets
export const NOTIFICATION_BG_PRESETS: NotificationBgPreset[] = [
  {
    id: 'notif_sky_pearl',
    name: 'سماوي لؤلؤي',
    badge: 'لؤلؤي',
    background: 'linear-gradient(135deg, #f0f9ff 0%, #eef2ff 52%, #ecfeff 100%)',
    borderColor: '#7dd3fc',
    textColor: '#0c4a6e',
    dotColor: '#10b981',
    shimmerColor: 'rgba(255, 255, 255, 0.72)',
    previewSwatch: 'linear-gradient(135deg, #bae6fd 0%, #c7d2fe 100%)',
    isDark: false,
  },
  {
    id: 'notif_amber_cream',
    name: 'ذهبي كريمي',
    badge: 'دافئ',
    background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 55%, #ffedd5 100%)',
    borderColor: '#fcd34d',
    textColor: '#78350f',
    dotColor: '#d97706',
    shimmerColor: 'rgba(255, 255, 255, 0.75)',
    previewSwatch: 'linear-gradient(135deg, #fde68a 0%, #fed7aa 100%)',
    isDark: false,
  },
  {
    id: 'notif_emerald_mint',
    name: 'نعناع زمردي',
    badge: 'منعش',
    background: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 55%, #ccfbf1 100%)',
    borderColor: '#6ee7b7',
    textColor: '#064e3b',
    dotColor: '#059669',
    shimmerColor: 'rgba(255, 255, 255, 0.74)',
    previewSwatch: 'linear-gradient(135deg, #a7f3d0 0%, #99f6e4 100%)',
    isDark: false,
  },
  {
    id: 'notif_rose_blossom',
    name: 'وردي باستيل',
    badge: 'ناعم',
    background: 'linear-gradient(135deg, #fff1f2 0%, #ffe4e6 55%, #fce7f3 100%)',
    borderColor: '#fda4af',
    textColor: '#881337',
    dotColor: '#e11d48',
    shimmerColor: 'rgba(255, 255, 255, 0.72)',
    previewSwatch: 'linear-gradient(135deg, #fecdd3 0%, #fbcfe8 100%)',
    isDark: false,
  },
  {
    id: 'notif_midnight_sapphire',
    name: 'ياقوت ليلي',
    badge: 'ليلي',
    background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 55%, #1d4ed8 100%)',
    borderColor: '#818cf8',
    textColor: '#f8fafc',
    dotColor: '#38bdf8',
    shimmerColor: 'rgba(255, 255, 255, 0.28)',
    previewSwatch: 'linear-gradient(135deg, #1e1b4b 0%, #1d4ed8 100%)',
    isDark: true,
  },
  {
    id: 'notif_obsidian_emerald',
    name: 'زمرد ليلي',
    badge: 'أنيق',
    background: 'linear-gradient(135deg, #064e3b 0%, #0f766e 55%, #0f172a 100%)',
    borderColor: '#34d399',
    textColor: '#ecfdf5',
    dotColor: '#34d399',
    shimmerColor: 'rgba(255, 255, 255, 0.26)',
    previewSwatch: 'linear-gradient(135deg, #064e3b 0%, #0f172a 100%)',
    isDark: true,
  },
];

export function getNotificationBgPresetById(presetId?: string): NotificationBgPreset {
  if (presetId) {
    const found = NOTIFICATION_BG_PRESETS.find((p) => p.id === presetId);
    if (found) return found;
  }
  return (
    NOTIFICATION_BG_PRESETS.find((p) => p.id === getDefaultNotificationBgPresetIdForTime()) ||
    NOTIFICATION_BG_PRESETS[1]
  );
}

export function hasSavedCustomNotificationBgPreset(
  user?: { id?: string; notificationBgPreset?: string } | null
): boolean {
  if (
    user?.notificationBgPreset &&
    NOTIFICATION_BG_PRESETS.some((p) => p.id === user.notificationBgPreset)
  ) {
    return true;
  }
  if (typeof window !== 'undefined') {
    try {
      const userScoped = user?.id ? localStorage.getItem(`shat_masr_notif_bg_preset_${user.id}`) : null;
      const globalVal = localStorage.getItem('shat_masr_notif_bg_preset');
      const candidate = userScoped || globalVal || '';
      if (candidate && NOTIFICATION_BG_PRESETS.some((p) => p.id === candidate)) {
        return true;
      }
    } catch {}
  }
  return false;
}

export function readSavedNotificationBgPresetId(
  user?: { id?: string; notificationBgPreset?: string } | null
): string {
  if (user?.notificationBgPreset && NOTIFICATION_BG_PRESETS.some((p) => p.id === user.notificationBgPreset)) {
    return user.notificationBgPreset;
  }
  if (typeof window !== 'undefined') {
    try {
      const userScoped = user?.id ? localStorage.getItem(`shat_masr_notif_bg_preset_${user.id}`) : null;
      const globalVal = localStorage.getItem('shat_masr_notif_bg_preset');
      const candidate = userScoped || globalVal || '';
      if (candidate && NOTIFICATION_BG_PRESETS.some((p) => p.id === candidate)) {
        return candidate;
      }
    } catch {}
  }
  return getDefaultNotificationBgPresetIdForTime();
}

export function saveNotificationBgPresetId(userId: string | undefined, presetId: string): void {
  const validId = getNotificationBgPresetById(presetId).id;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('shat_masr_notif_bg_preset', validId);
      if (userId) {
        localStorage.setItem(`shat_masr_notif_bg_preset_${userId}`, validId);
      }
      window.dispatchEvent(new CustomEvent('shatmasr:notif_bg_updated', { detail: { presetId: validId } }));
    } catch {}
  }
}

export function clearSavedNotificationBgPreset(userId?: string): void {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem('shat_masr_notif_bg_preset');
      if (userId) {
        localStorage.removeItem(`shat_masr_notif_bg_preset_${userId}`);
      }
      const fallbackId = getDefaultNotificationBgPresetIdForTime();
      window.dispatchEvent(new CustomEvent('shatmasr:notif_bg_updated', { detail: { presetId: fallbackId } }));
    } catch {}
  }
}
