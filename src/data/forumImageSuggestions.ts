export interface ForumSuggestedImage {
  id: string;
  title: string;
  badge: string;
  subtitle: string;
  variantIndex: number;
  dataUrl: string;
}

interface ThemePreset {
  id: string;
  keywords: RegExp;
  title: string;
  badge: string;
  palettes: Array<{ bg1: string; bg2: string; accent: string; badgeIcon: string }>;
  emoji: string;
  subtitle: string;
  motif: 'pyramids' | 'hearts' | 'coffee' | 'music' | 'dice' | 'sparkles' | 'handshake' | 'moon' | 'football' | 'greeting';
}

const FORUM_SUGGESTION_THEMES: ThemePreset[] = [
  {
    id: 'egypt_nile',
    keywords: /مصر|القاهرة|اسكندرية|إسكندرية|النيل|الأهرامات|اهرامات|بلدنا|مصري|ولاد البلد|شط مصر/i,
    title: 'روح مصر والنيل',
    badge: 'مصر 🇪🇬',
    emoji: '🇪🇬',
    subtitle: 'ليالي النيل وأحلى صحبة في شات مصر',
    motif: 'pyramids',
    palettes: [
      { bg1: '#7f1d1d', bg2: '#b45309', accent: '#fde68a', badgeIcon: '🏛️' },
      { bg1: '#0f172a', bg2: '#991b1b', accent: '#fcd34d', badgeIcon: '⛵' },
      { bg1: '#4c1d95', bg2: '#d97706', accent: '#fef08a', badgeIcon: '🇪🇬' },
    ],
  },
  {
    id: 'love_hearts',
    keywords: /حب|قلب|مشاعر|شوق|غزل|رومانسي|حبيبي|مودة|سعادة|فرح|ورد/i,
    title: 'رسالة مودة ومشاعر',
    badge: 'مودة 💖',
    emoji: '💖',
    subtitle: 'كلمات دافئة تلامس القلوب',
    motif: 'hearts',
    palettes: [
      { bg1: '#831843', bg2: '#6d28d9', accent: '#fbcfe8', badgeIcon: '🌹' },
      { bg1: '#9f1239', bg2: '#db2777', accent: '#fecdd3', badgeIcon: '💞' },
      { bg1: '#581c87', bg2: '#be185d', accent: '#fde047', badgeIcon: '✨' },
    ],
  },
  {
    id: 'coffee_chat',
    keywords: /قهوة|شاي|صباح|مساء|فطار|سهرة|مزاج|روقان|قعدة|كافيه|نسكافيه/i,
    title: 'فنجان قهوة وروقان',
    badge: 'قهوة ☕',
    emoji: '☕',
    subtitle: 'سوالف رايقة مع أحلى ناس',
    motif: 'coffee',
    palettes: [
      { bg1: '#78350f', bg2: '#4c1d95', accent: '#fcd34d', badgeIcon: '☕' },
      { bg1: '#451a03', bg2: '#b45309', accent: '#fde68a', badgeIcon: '🌅' },
      { bg1: '#312e81', bg2: '#92400e', accent: '#fed7aa', badgeIcon: '🥐' },
    ],
  },
  {
    id: 'music_tarab',
    keywords: /اغنية|أغنية|طرب|موسيقى|عود|غناء|فيروز|ام كلثوم|أم كلثوم|صوت|مهرجان/i,
    title: 'نغمات وطرب أصيل',
    badge: 'طرب 🎵',
    emoji: '🎵',
    subtitle: 'أجواء موسيقية ساحرة في المنتدى',
    motif: 'music',
    palettes: [
      { bg1: '#5b21b6', bg2: '#0f766e', accent: '#a7f3d0', badgeIcon: '🎶' },
      { bg1: '#1e1b4b', bg2: '#be185d', accent: '#f9a8d4', badgeIcon: '🎧' },
      { bg1: '#3b0764', bg2: '#0284c7', accent: '#bae6fd', badgeIcon: '🎤' },
    ],
  },
  {
    id: 'games_fun',
    keywords: /لعب|لعبة|لودو|تحدي|صراحة|فوز|ضحك|هزار|نكتة|كسب|مسابقة/i,
    title: 'ضحك ولعب وتحدي',
    badge: 'ترفيه 🎲',
    emoji: '🎲',
    subtitle: 'تحديات وضحك مع الأصدقاء',
    motif: 'dice',
    palettes: [
      { bg1: '#6d28d9', bg2: '#d97706', accent: '#fef08a', badgeIcon: '🎯' },
      { bg1: '#047857', bg2: '#2563eb', accent: '#fde047', badgeIcon: '🎲' },
      { bg1: '#be123c', bg2: '#7c3aed', accent: '#fbcfe8', badgeIcon: '🏆' },
    ],
  },
  {
    id: 'football_sports',
    keywords: /كورة|كرة|الأهلي|الزمالك|ماتش|هدف|بطولة|رياضة|ملعب|جيم/i,
    title: 'حماس الملاعب والرياضة',
    badge: 'رياضة ⚽',
    emoji: '⚽',
    subtitle: 'نقاشات المباريات والروح الرياضية',
    motif: 'football',
    palettes: [
      { bg1: '#065f46', bg2: '#0f172a', accent: '#6ee7b7', badgeIcon: '⚽' },
      { bg1: '#991b1b', bg2: '#1e293b', accent: '#fde047', badgeIcon: '🏟️' },
      { bg1: '#1d4ed8', bg2: '#047857', accent: '#a7f3d0', badgeIcon: '🥇' },
    ],
  },
  {
    id: 'wisdom_quote',
    keywords: /حكمة|نصيحة|دعاء|ربنا|الحمد|أمل|حياة|نجاح|تفكير|كلام|خير/i,
    title: 'خواطر وحكم راقية',
    badge: 'خواطر ✨',
    emoji: '✨',
    subtitle: 'تأملات وكلمات من القلب',
    motif: 'sparkles',
    palettes: [
      { bg1: '#312e81', bg2: '#92400e', accent: '#fef3c7', badgeIcon: '🌟' },
      { bg1: '#0f766e', bg2: '#1e3a8a', accent: '#a5f3fc', badgeIcon: '📖' },
      { bg1: '#4c1d95', bg2: '#115e59', accent: '#fde68a', badgeIcon: '🕊️' },
    ],
  },
  {
    id: 'friendship_party',
    keywords: /صداقة|اصدقاء|أصدقاء|صحبة|اخوات|نور|منورين|اهلا|أهلاً|ترحيب|سلام|تعارف/i,
    title: 'لمة الأصدقاء والتعارف',
    badge: 'صداقة 🤝',
    emoji: '🤝',
    subtitle: 'أهلاً بأجمل صحبة وأهل كرم',
    motif: 'handshake',
    palettes: [
      { bg1: '#581c87', bg2: '#be185d', accent: '#fde047', badgeIcon: '👋' },
      { bg1: '#0369a1', bg2: '#6d28d9', accent: '#e0f2fe', badgeIcon: '🌸' },
      { bg1: '#b45309', bg2: '#9f1239', accent: '#fef08a', badgeIcon: '🎊' },
    ],
  },
  {
    id: 'night_stars',
    keywords: /ليل|قمر|نجوم|سهر|نوم|هواء|بحر|غروب|شمس|طبيعة|اسكندرية/i,
    title: 'سهرة تحت النجوم',
    badge: 'سهرة 🌙',
    emoji: '🌙',
    subtitle: 'نسيم هادئ وسهرة جميلة',
    motif: 'moon',
    palettes: [
      { bg1: '#1e1b4b', bg2: '#7e22ce', accent: '#fde68a', badgeIcon: '🌙' },
      { bg1: '#0f172a', bg2: '#0369a1', accent: '#bae6fd', badgeIcon: '🌊' },
      { bg1: '#3b0764', bg2: '#be185d', accent: '#fbcfe8', badgeIcon: '⭐' },
    ],
  },
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderMotifIllustration(motif: ThemePreset['motif'], accent: string): string {
  switch (motif) {
    case 'pyramids':
      return `
        <path d="M90 365 L235 190 L375 365 Z" fill="${accent}" fill-opacity="0.18"/>
        <path d="M295 365 L455 155 L615 365 Z" fill="#ffffff" fill-opacity="0.14"/>
        <path d="M510 365 L645 225 L750 365 Z" fill="${accent}" fill-opacity="0.12"/>
        <path d="M60 368 Q 250 350, 420 368 T 740 368" fill="none" stroke="${accent}" stroke-width="2.5" stroke-opacity="0.45"/>
      `;
    case 'hearts':
      return `
        <circle cx="150" cy="120" r="65" fill="${accent}" fill-opacity="0.12"/>
        <circle cx="670" cy="310" r="85" fill="#ffffff" fill-opacity="0.08"/>
        <path d="M135 280 c-20 -25 5 -55 30 -35 c25 -20 50 10 30 35 l-30 28 z" fill="${accent}" fill-opacity="0.22"/>
        <path d="M615 115 c-15 -18 4 -40 22 -26 c18 -14 37 8 22 26 l-22 20 z" fill="#ffffff" fill-opacity="0.18"/>
      `;
    case 'coffee':
      return `
        <circle cx="660" cy="145" r="78" fill="${accent}" fill-opacity="0.16"/>
        <path d="M110 295 Q128 250 112 210 M142 295 Q160 245 144 205" stroke="${accent}" stroke-width="3" stroke-linecap="round" fill="none" stroke-opacity="0.35"/>
      `;
    case 'music':
      return `
        <path d="M70 300 Q190 220 320 295 T580 280 T740 300" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.32"/>
        <path d="M70 325 Q190 245 320 320 T580 305 T740 325" fill="none" stroke="#ffffff" stroke-width="2" stroke-opacity="0.2"/>
      `;
    case 'football':
      return `
        <circle cx="400" cy="220" r="148" fill="none" stroke="${accent}" stroke-width="2" stroke-opacity="0.2" stroke-dasharray="10 8"/>
        <line x1="70" y1="360" x2="730" y2="360" stroke="${accent}" stroke-width="2" stroke-opacity="0.28"/>
      `;
    default:
      return `
        <circle cx="115" cy="340" r="120" fill="#ffffff" fill-opacity="0.06"/>
        <circle cx="690" cy="100" r="95" fill="${accent}" fill-opacity="0.14"/>
      `;
  }
}

function buildIllustratedSvgDataUrl(preset: ThemePreset, snippetText: string, variantIdx: number): string {
  const palette = preset.palettes[variantIdx % preset.palettes.length];
  const cleanSnippet = snippetText.trim().replace(/\s+/g, ' ').slice(0, 46);
  const headline = cleanSnippet || preset.title;
  const motifMarkup = renderMotifIllustration(preset.motif, palette.accent);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="440" viewBox="0 0 800 440">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${palette.bg1}" />
      <stop offset="100%" stop-color="${palette.bg2}" />
    </linearGradient>
    <radialGradient id="glow" cx="72%" cy="22%" r="60%">
      <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.34" />
      <stop offset="100%" stop-color="${palette.accent}" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="800" height="440" rx="28" fill="url(#bg)" />
  <rect width="800" height="440" rx="28" fill="url(#glow)" />
  ${motifMarkup}
  <rect x="36" y="34" width="728" height="372" rx="24" fill="none" stroke="${palette.accent}" stroke-opacity="0.38" stroke-width="2" />
  <rect x="308" y="48" width="184" height="32" rx="16" fill="#000000" fill-opacity="0.28" stroke="${palette.accent}" stroke-opacity="0.45" />
  <text x="400" y="69" text-anchor="middle" font-family="Cairo, Tajawal, Arial, sans-serif" font-weight="800" font-size="14" fill="${palette.accent}" direction="rtl">${escapeXml(preset.title)}</text>
  <text x="400" y="168" text-anchor="middle" font-size="78">${palette.badgeIcon}</text>
  <text x="400" y="254" text-anchor="middle" font-family="Cairo, Tajawal, Arial, sans-serif" font-weight="800" font-size="29" fill="#ffffff" direction="rtl">${escapeXml(headline)}</text>
  <text x="400" y="308" text-anchor="middle" font-family="Tajawal, Cairo, Arial, sans-serif" font-weight="600" font-size="19" fill="${palette.accent}" direction="rtl">${escapeXml(preset.subtitle)}</text>
  <text x="400" y="376" text-anchor="middle" font-family="Cairo, Arial, sans-serif" font-weight="700" font-size="14" fill="#ffffff" fill-opacity="0.7" direction="rtl">منتدى شات مصر • صورة تعبيرية</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function suggestForumImagesForText(text: string, variantSeed: number = 0): ForumSuggestedImage[] {
  const trimmed = (text || '').trim();
  const matched = trimmed.length >= 2
    ? FORUM_SUGGESTION_THEMES.filter((t) => t.keywords.test(trimmed))
    : [];

  const pool = matched.length > 0
    ? [...matched, ...FORUM_SUGGESTION_THEMES.filter((t) => !matched.includes(t))]
    : [
        FORUM_SUGGESTION_THEMES[7],
        FORUM_SUGGESTION_THEMES[0],
        FORUM_SUGGESTION_THEMES[6],
        FORUM_SUGGESTION_THEMES[2],
        FORUM_SUGGESTION_THEMES[1],
        FORUM_SUGGESTION_THEMES[8],
      ];

  const rotatedPool = pool.map((_, idx) => pool[(idx + (variantSeed > 0 ? Math.floor(variantSeed / 2) : 0)) % pool.length]);
  const deduped: ThemePreset[] = [];
  for (const item of rotatedPool) {
    if (!deduped.some((d) => d.id === item.id)) deduped.push(item);
    if (deduped.length >= 6) break;
  }

  return deduped.map((preset, idx) => {
    const vIdx = (variantSeed + idx) % preset.palettes.length;
    return {
      id: `${preset.id}_v${vIdx}`,
      title: preset.title,
      badge: preset.badge,
      subtitle: preset.subtitle,
      variantIndex: vIdx,
      dataUrl: buildIllustratedSvgDataUrl(preset, trimmed, vIdx),
    };
  });
}
