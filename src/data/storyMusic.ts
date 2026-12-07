// Story music tracks removed per product specification — keep empty export stubs only for legacy imports if any
export interface StoryMusicTrack {
  id: string;
  title: string;
  artist: string;
  emoji: string;
  url: string;
}

export const STORY_MUSIC_TRACKS: StoryMusicTrack[] = [];

export function getStoryMusicById(_trackId?: string): StoryMusicTrack | undefined {
  return undefined;
}
