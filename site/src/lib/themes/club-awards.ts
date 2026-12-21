// The club's own year-end nominations (members' vote, announced in the chat). Add a year when they are announced.
// `who` is matched to a roster name or profile nick (case-insensitive), or `slug` names the player outright
// (the vote spells some nicks differently); unmatched names show as plain text.
export interface ClubAward { title: string; icon: string; who: string; slug?: string }
export const CLUB_AWARDS: Record<number, { video?: string; items: ClubAward[] }> = {
  2026: {
    video: 'https://youtu.be/d-Y4m9JzdiU',
    items: [
      { title: 'Найприємніший гравець', icon: '🥰', who: 'Малина' },
      { title: 'Найкращий чорний', icon: '🖤', who: 'Seezov' },
      { title: 'Найкращі промови на 1', icon: '🎤', who: 'Фрау' },
      { title: 'Містер (місіс) жарт', icon: '😂', who: 'Залізний' },
      { title: 'Найкращий червоний', icon: '❤️', who: 'Малина' },
      { title: 'Найкращий організатор', icon: '📋', who: 'Серпень' },
      { title: 'Найперспективніший гравець', icon: '🌟', who: 'Мєлок' },
      { title: 'Найкращий ментор', icon: '🧠', who: 'Залізний' },
      { title: 'Найкращі меми в чаті', icon: '🤣', who: 'Анатоліч', slug: 'anatolich' },
      { title: 'Найтоксичніший гравець клубу', icon: '☢️', who: 'Green' },
      { title: 'Найкращий суддя', icon: '⚖️', who: 'Луна' },
    ],
  },
};
