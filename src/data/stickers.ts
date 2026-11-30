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

export const ANIMATED_GIF_STICKERS: StickerItem[] = [
  {
    id: 'stk_love',
    emoji: '❤️',
    label: 'أحبك',
    category: 'animated',
    gifUrl: '/animated-emojis/heart.gif',
    bgGradient: 'from-rose-50 to-pink-100 border-rose-200 text-rose-700',
  },
  {
    id: 'stk_heart_eyes',
    emoji: '😍',
    label: 'إعجاب',
    category: 'animated',
    gifUrl: '/animated-emojis/heart_eyes.gif',
    bgGradient: 'from-pink-50 to-rose-100 border-pink-200 text-rose-700',
  },
  {
    id: 'stk_kiss',
    emoji: '😘',
    label: 'قبلة',
    category: 'animated',
    gifUrl: '/animated-emojis/kiss.gif',
    bgGradient: 'from-rose-50 to-fuchsia-100 border-rose-200 text-rose-700',
  },
  {
    id: 'stk_hug',
    emoji: '🤗',
    label: 'احتضان',
    category: 'animated',
    gifUrl: '/animated-emojis/hug.gif',
    bgGradient: 'from-purple-50 to-pink-100 border-purple-200 text-purple-700',
  },
  {
    id: 'stk_laugh',
    emoji: '😂',
    label: 'ضحك',
    category: 'animated',
    gifUrl: '/animated-emojis/laugh.gif',
    bgGradient: 'from-amber-50 to-yellow-100 border-amber-200 text-amber-700',
  },
  {
    id: 'stk_cool',
    emoji: '😎',
    label: 'رائع',
    category: 'animated',
    gifUrl: '/animated-emojis/cool.gif',
    bgGradient: 'from-sky-50 to-indigo-100 border-sky-200 text-sky-800',
  },
  {
    id: 'stk_clap',
    emoji: '👏',
    label: 'تصفيق',
    category: 'animated',
    gifUrl: '/animated-emojis/clap.gif',
    bgGradient: 'from-sky-50 to-blue-100 border-sky-200 text-sky-700',
  },
  {
    id: 'stk_thumbs',
    emoji: '👍',
    label: 'ممتاز',
    category: 'animated',
    gifUrl: '/animated-emojis/thumbs.gif',
    bgGradient: 'from-emerald-50 to-teal-100 border-emerald-200 text-emerald-700',
  },
  {
    id: 'stk_hundred',
    emoji: '💯',
    label: 'مئة بالمئة',
    category: 'animated',
    gifUrl: '/animated-emojis/hundred.gif',
    bgGradient: 'from-emerald-50 to-sky-100 border-emerald-200 text-emerald-800',
  },
  {
    id: 'stk_fire',
    emoji: '🔥',
    label: 'نار',
    category: 'animated',
    gifUrl: '/animated-emojis/fire.gif',
    bgGradient: 'from-orange-50 to-red-100 border-orange-200 text-orange-700',
  },
  {
    id: 'stk_party',
    emoji: '🎉',
    label: 'احتفال',
    category: 'animated',
    gifUrl: '/animated-emojis/party.gif',
    bgGradient: 'from-indigo-50 to-purple-100 border-indigo-200 text-indigo-700',
  },
  {
    id: 'stk_sparkle',
    emoji: '✨',
    label: 'تألق',
    category: 'animated',
    gifUrl: '/animated-emojis/sparkle.gif',
    bgGradient: 'from-indigo-50 to-purple-100 border-indigo-200 text-indigo-800',
  },
  {
    id: 'stk_star',
    emoji: '⭐',
    label: 'نجمة',
    category: 'animated',
    gifUrl: '/animated-emojis/star.gif',
    bgGradient: 'from-amber-50 to-yellow-100 border-amber-200 text-amber-800',
  },
  {
    id: 'stk_crown',
    emoji: '👑',
    label: 'تاج',
    category: 'animated',
    gifUrl: '/animated-emojis/crown.gif',
    bgGradient: 'from-amber-50 to-yellow-100 border-amber-200 text-amber-700',
  },
  {
    id: 'stk_diamond',
    emoji: '💎',
    label: 'ألماس',
    category: 'animated',
    gifUrl: '/animated-emojis/diamond.gif',
    bgGradient: 'from-cyan-50 to-sky-100 border-cyan-200 text-cyan-700',
  },
  {
    id: 'stk_rose',
    emoji: '🌹',
    label: 'وردة',
    category: 'animated',
    gifUrl: '/animated-emojis/rose.gif',
    bgGradient: 'from-rose-50 to-emerald-50 border-rose-200 text-rose-700',
  },
];

export const STICKERS_CATALOG: StickerItem[] = ANIMATED_GIF_STICKERS;

const STICKER_LABEL_TO_GIF: Record<string, string> = {
  'أهلاً وسهلاً': '/animated-emojis/cool.gif',
  'YES!': '/animated-emojis/hundred.gif',
  'NO!': '/animated-emojis/thumbs.gif',
  'منورين': '/animated-emojis/sparkle.gif',
  'أحبك': '/animated-emojis/heart.gif',
  'عاش': '/animated-emojis/clap.gif',
  'ضحكة': '/animated-emojis/laugh.gif',
  'مبروك': '/animated-emojis/party.gif',
  'ملكي': '/animated-emojis/crown.gif',
  'وردة': '/animated-emojis/rose.gif',
  'قهوة': '/animated-emojis/star.gif',
  'نار': '/animated-emojis/fire.gif',
  'ألماس': '/animated-emojis/diamond.gif',
  'بوسة': '/animated-emojis/kiss.gif',
  'كل الود': '/animated-emojis/hug.gif',
  'تحية': '/animated-emojis/heart_eyes.gif',
};

export function resolveStickerUrl(rawUrl?: string, label?: string): string {
  if (rawUrl && rawUrl.startsWith('/animated-emojis/')) {
    return rawUrl;
  }
  if (rawUrl && rawUrl.startsWith('data:image/svg+xml')) {
    const decoded = (() => {
      try {
        return decodeURIComponent(rawUrl);
      } catch {
        return rawUrl;
      }
    })();
    for (const [k, gifPath] of Object.entries(STICKER_LABEL_TO_GIF)) {
      if (decoded.includes(k)) return gifPath;
    }
    if (label) {
      for (const [k, gifPath] of Object.entries(STICKER_LABEL_TO_GIF)) {
        if (label.includes(k)) return gifPath;
      }
    }
    return '/animated-emojis/heart.gif';
  }
  if (!rawUrl) {
    if (label) {
      const match = ANIMATED_GIF_STICKERS.find((s) => label.includes(s.label) || s.label.includes(label));
      if (match) return match.gifUrl;
    }
    return '/animated-emojis/heart.gif';
  }
  return rawUrl;
}
