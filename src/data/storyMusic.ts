export interface StoryMusicTrack {
  id: string;
  title: string;
  artist: string;
  mood: string;
  emoji: string;
  url: string;
}

export const STORY_MUSIC_TRACKS: StoryMusicTrack[] = [
  {
    id: 'nile_breeze',
    title: 'نسيم النيل',
    artist: 'موسيقى هادئة',
    mood: 'رومانسي ورايق',
    emoji: '🌊',
    url: '/audio/stories/nile_breeze.wav',
  },
  {
    id: 'soft_oud',
    title: 'عود هادئ',
    artist: 'ألحان شرقية',
    mood: 'طرب أصيل',
    emoji: '🪕',
    url: '/audio/stories/soft_oud.wav',
  },
  {
    id: 'happy_vibes',
    title: 'أجواء مبهجة',
    artist: 'إيقاع سعيد',
    mood: 'طاقة وبهجة',
    emoji: '✨',
    url: '/audio/stories/happy_vibes.wav',
  },
  {
    id: 'sunset_piano',
    title: 'بيانو الغروب',
    artist: 'عزف كلاسيك',
    mood: 'دافئ وعميق',
    emoji: '🎹',
    url: '/audio/stories/sunset_piano.wav',
  },
  {
    id: 'chill_beats',
    title: 'إيقاع رايق',
    artist: 'لوفاي شات مصر',
    mood: 'سهر وروقان',
    emoji: '🎧',
    url: '/audio/stories/chill_beats.wav',
  },
];

export function getStoryMusicById(trackId?: string): StoryMusicTrack | null {
  if (!trackId) return null;
  return STORY_MUSIC_TRACKS.find((t) => t.id === trackId) || null;
}
