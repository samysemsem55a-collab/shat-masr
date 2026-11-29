export interface StickerItem {
  id: string;
  emoji: string;
  label: string;
  category: 'animated' | 'static';
  gifUrl: string;
  animationClass?: string;
  bgGradient: string;
}

export const CURATED_EMOJIS: { label: string; emojis: string[] }[] = [
  {
    label: 'مشاعر وتفاعل',
    emojis: ['😀', '😂', '🤣', '🥹', '😍', '🥰', '😘', '😎', '🤩', '🥳', '😊', '😉', '🤗', '🤔', '😴', '🥺']
  },
  {
    label: 'قلوب ومحبة',
    emojis: ['❤️', '🩷', '🧡', '💛', '💚', '💙', '💜', '🤍', '💖', '💝', '💘', '🫶', '🌹', '💐', '🌸', '✨']
  },
  {
    label: 'تحيات واحتفال',
    emojis: ['👋', '🤝', '👏', '🙌', '🙏', '🔥', '👑', '💎', '🎉', '🎊', '🎶', '☕', '🇪🇬', '🌙', '⭐', '💯']
  }
];

function makeStickerSvgDataUri(opts: {
  c1: string;
  c2: string;
  border: string;
  emoji: string;
  title: string;
  sub?: string;
}): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${opts.c1}"/>
        <stop offset="100%" stop-color="${opts.c2}"/>
      </linearGradient>
    </defs>
    <rect x="8" y="8" width="144" height="144" rx="34" fill="url(#g)" stroke="${opts.border}" stroke-width="5"/>
    <circle cx="32" cy="30" r="5" fill="rgba(255,255,255,0.55)"/>
    <circle cx="128" cy="34" r="3.5" fill="rgba(255,255,255,0.55)"/>
    <text x="80" y="76" font-size="54" text-anchor="middle" dominant-baseline="central">${esc(opts.emoji)}</text>
    <rect x="18" y="106" width="124" height="34" rx="14" fill="rgba(15,23,42,0.72)"/>
    <text x="80" y="124" font-family="Cairo,Tahoma,sans-serif" font-weight="900" font-size="${opts.title.length > 9 ? 16 : 19}" fill="#ffffff" text-anchor="middle" dominant-baseline="central">${esc(opts.title)}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const ANIMATED_GIF_STICKERS: StickerItem[] = [
  {
    id: 'stk_ahlan',
    emoji: '👋',
    label: 'أهلاً وسهلاً',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#f59e0b',
      c2: '#ec4899',
      border: '#fde68a',
      emoji: '👋',
      title: 'أهلاً وسهلاً',
    }),
    bgGradient: 'from-amber-50 to-rose-100 border-amber-200 text-amber-800',
  },
  {
    id: 'stk_yes',
    emoji: '✅',
    label: 'YES!',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#10b981',
      c2: '#0284c7',
      border: '#a7f3d0',
      emoji: '🙌',
      title: 'YES!',
    }),
    bgGradient: 'from-emerald-50 to-sky-100 border-emerald-200 text-emerald-800',
  },
  {
    id: 'stk_no',
    emoji: '🙅',
    label: 'NO!',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#ef4444',
      c2: '#f97316',
      border: '#fecaca',
      emoji: '🙅',
      title: 'NO!',
    }),
    bgGradient: 'from-red-50 to-orange-100 border-red-200 text-red-800',
  },
  {
    id: 'stk_mnawwareen',
    emoji: '✨',
    label: 'منورين ✨',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#6366f1',
      c2: '#a855f7',
      border: '#ddd6fe',
      emoji: '✨',
      title: 'منورين',
    }),
    bgGradient: 'from-indigo-50 to-purple-100 border-indigo-200 text-indigo-800',
  },
  {
    id: 'stk_love',
    emoji: '❤️',
    label: 'أحبك ❤️',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#e11d48',
      c2: '#f43f5e',
      border: '#fecdd3',
      emoji: '❤️',
      title: 'أحبك',
    }),
    bgGradient: 'from-rose-50 to-pink-100 border-rose-200 text-rose-700',
  },
  {
    id: 'stk_ash',
    emoji: '👏',
    label: 'عاش 👏',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#0ea5e9',
      c2: '#2563eb',
      border: '#bae6fd',
      emoji: '👏',
      title: 'عاش بجد',
    }),
    bgGradient: 'from-sky-50 to-blue-100 border-sky-200 text-sky-700',
  },
  {
    id: 'stk_laugh',
    emoji: '😂',
    label: 'ضحكة 😂',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#f59e0b',
      c2: '#eab308',
      border: '#fef08a',
      emoji: '😂',
      title: 'هههههه',
    }),
    bgGradient: 'from-amber-50 to-yellow-100 border-amber-200 text-amber-700',
  },
  {
    id: 'stk_mabrook',
    emoji: '🎉',
    label: 'مبروك 🎉',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#8b5cf6',
      c2: '#ec4899',
      border: '#e9d5ff',
      emoji: '🎉',
      title: 'ألف مبروك',
    }),
    bgGradient: 'from-indigo-50 to-purple-100 border-indigo-200 text-indigo-700',
  },
  {
    id: 'stk_crown',
    emoji: '👑',
    label: 'ملكي 👑',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#d97706',
      c2: '#f59e0b',
      border: '#fde68a',
      emoji: '👑',
      title: 'تاج الملك',
    }),
    bgGradient: 'from-amber-50 to-yellow-100 border-amber-200 text-amber-700',
  },
  {
    id: 'stk_rose',
    emoji: '🌹',
    label: 'وردة لك 🌹',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#be123c',
      c2: '#10b981',
      border: '#fda4af',
      emoji: '🌹',
      title: 'وردة ليك',
    }),
    bgGradient: 'from-rose-50 to-emerald-50 border-rose-200 text-rose-700',
  },
  {
    id: 'stk_coffee',
    emoji: '☕',
    label: 'قهوة ☕',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#78350f',
      c2: '#d97706',
      border: '#fed7aa',
      emoji: '☕',
      title: 'أحلى قهوة',
    }),
    bgGradient: 'from-amber-50 to-orange-100 border-amber-200 text-amber-800',
  },
  {
    id: 'stk_fire',
    emoji: '🔥',
    label: 'نار 🔥',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#dc2626',
      c2: '#f97316',
      border: '#fed7aa',
      emoji: '🔥',
      title: 'ولعة نار',
    }),
    bgGradient: 'from-orange-50 to-red-100 border-orange-200 text-orange-700',
  },
  {
    id: 'stk_diamond',
    emoji: '💎',
    label: 'ألماسة 💎',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#06b6d4',
      c2: '#3b82f6',
      border: '#a5f3fc',
      emoji: '💎',
      title: 'أنت ألماس',
    }),
    bgGradient: 'from-cyan-50 to-sky-100 border-cyan-200 text-cyan-700',
  },
  {
    id: 'stk_kiss',
    emoji: '😘',
    label: 'بوسة 😘',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#db2777',
      c2: '#a21caf',
      border: '#fbcfe8',
      emoji: '😘',
      title: 'أحلى بوسة',
    }),
    bgGradient: 'from-rose-50 to-fuchsia-100 border-rose-200 text-rose-700',
  },
  {
    id: 'stk_hug',
    emoji: '🫶',
    label: 'كل الود 🫶',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#9333ea',
      c2: '#ec4899',
      border: '#f3e8ff',
      emoji: '🫶',
      title: 'كل الود',
    }),
    bgGradient: 'from-purple-50 to-pink-100 border-purple-200 text-purple-700',
  },
  {
    id: 'stk_salute',
    emoji: '🤝',
    label: 'تحية طيبة 🤝',
    category: 'animated',
    gifUrl: makeStickerSvgDataUri({
      c1: '#059669',
      c2: '#0d9488',
      border: '#99f6e4',
      emoji: '🤝',
      title: 'تحية طيبة',
    }),
    bgGradient: 'from-emerald-50 to-teal-100 border-emerald-200 text-emerald-700',
  },
];

export const STICKERS_CATALOG: StickerItem[] = ANIMATED_GIF_STICKERS;

const LEGACY_GIF_FALLBACK_MAP: Record<string, string> = {
  '/animated-emojis/heart.gif': ANIMATED_GIF_STICKERS[4].gifUrl,
  '/animated-emojis/fire.gif': ANIMATED_GIF_STICKERS[11].gifUrl,
  '/animated-emojis/laugh.gif': ANIMATED_GIF_STICKERS[6].gifUrl,
  '/animated-emojis/heart_eyes.gif': ANIMATED_GIF_STICKERS[4].gifUrl,
  '/animated-emojis/crown.gif': ANIMATED_GIF_STICKERS[8].gifUrl,
  '/animated-emojis/rose.gif': ANIMATED_GIF_STICKERS[9].gifUrl,
  '/animated-emojis/sparkle.gif': ANIMATED_GIF_STICKERS[3].gifUrl,
  '/animated-emojis/clap.gif': ANIMATED_GIF_STICKERS[5].gifUrl,
  '/animated-emojis/party.gif': ANIMATED_GIF_STICKERS[7].gifUrl,
  '/animated-emojis/diamond.gif': ANIMATED_GIF_STICKERS[12].gifUrl,
  '/animated-emojis/kiss.gif': ANIMATED_GIF_STICKERS[13].gifUrl,
  '/animated-emojis/star.gif': ANIMATED_GIF_STICKERS[3].gifUrl,
  '/animated-emojis/hundred.gif': ANIMATED_GIF_STICKERS[1].gifUrl,
  '/animated-emojis/hug.gif': ANIMATED_GIF_STICKERS[14].gifUrl,
  '/animated-emojis/cool.gif': ANIMATED_GIF_STICKERS[0].gifUrl,
  '/animated-emojis/thumbs.gif': ANIMATED_GIF_STICKERS[15].gifUrl,
};

export function resolveStickerUrl(rawUrl?: string, label?: string): string {
  if (!rawUrl) {
    return ANIMATED_GIF_STICKERS[0].gifUrl;
  }
  if (LEGACY_GIF_FALLBACK_MAP[rawUrl]) {
    return LEGACY_GIF_FALLBACK_MAP[rawUrl];
  }
  if (rawUrl.startsWith('/animated-emojis/')) {
    const matchByLabel = label
      ? ANIMATED_GIF_STICKERS.find((s) => s.label.includes(label) || label.includes(s.label))
      : undefined;
    return matchByLabel?.gifUrl || ANIMATED_GIF_STICKERS[0].gifUrl;
  }
  return rawUrl;
}
