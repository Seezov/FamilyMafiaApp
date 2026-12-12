// A real evening (Thursday 2026-04-30, four games) from the treasurer's sheet.
import { DEFAULT_CONFIG, type DayDoc, type PaymentsConfig, type PlayedGame } from '../payments';

const counts: Record<string, number> = {
  Залізний: 4, Серпень: 2, Ростішка: 1, Seezov: 3, Фрау: 4, Хоттабич: 4, Німфа: 4, Kulav: 4, Шпак: 4, Скай: 3, Флекс: 3, Єнотик: 2, 'Don`Tright': 3,
};

export const games: PlayedGame[] = [0, 1, 2, 3].map((i) => ({
  season: 32, date: '2026-04-30', host: 'Луна',
  players: Object.entries(counts).filter(([, n]) => n > i).map(([p]) => p),
}));

export const cfg: PaymentsConfig = {
  ...DEFAULT_CONFIG,
  statuses: { Серпень: 'Організатор', Ростішка: 'С/Ш', Шпак: 'С/Ш_new', Єнотик: 'С/Ш_new' },
};

const card = (n: number) => ({ card: n, receiver: 'Луна' });
export const day: DayDoc = {
  date: '2026-04-30', eventType: null, organizer: 'Серпень',
  marks: {
    Залізний: { free: 'суддя', receiver: 'Луна' }, Seezov: { free: 'суддя', receiver: 'Луна' }, Флекс: { free: 'суддя', receiver: 'Луна' },
    Ростішка: card(50),
    Фрау: card(150), Хоттабич: card(150), Німфа: card(150), Kulav: card(150), Скай: card(150), 'Don`Tright': card(150),
  },
};
