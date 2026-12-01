// Seating for a marathon or series on one table: 10 players, every game a different seat for each of them.
// A random Latin square: game g, seat s → player perm[(row[g] + col[s]) % 10]. Within each block of 10 games
// every player sits on every seat exactly once; an 11th game starts a fresh square.

export const SEATS = 10;
export type SeriesType = 'marathon' | 'series';
export const SERIES_LABEL: Record<SeriesType, string> = { marathon: 'Марафон', series: 'Серія' };
export const MAX_SERIES_GAMES = 20;

function shuffled(n: number, rand: () => number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Games × seats (index = seat − 1) of player names. */
export function seating(players: string[], games: number, rand: () => number = Math.random): string[][] {
  if (players.length !== SEATS) throw new Error(`Потрібно рівно ${SEATS} гравців`);
  const out: string[][] = [];
  while (out.length < games) {
    const perm = shuffled(SEATS, rand), row = shuffled(SEATS, rand), col = shuffled(SEATS, rand);
    for (let g = 0; g < SEATS && out.length < games; g++) {
      out.push(Array.from({ length: SEATS }, (_, s) => players[perm[(row[g] + col[s]) % SEATS]]));
    }
  }
  return out;
}

/** «Марафон · гра 3»: the label the game gets on /host/ and on the games page. */
export const seriesGameLabel = (type: SeriesType, game: number) => `${SERIES_LABEL[type]} · гра ${game}`;

export interface Sub { out: string; in: string; from: number }

/** A substitution: [incoming] takes [outgoing]'s seats from game [from] (1-based) on, so seats stay unique. */
export function substitute(rounds: string[][], players: string[], outgoing: string, incoming: string, from: number) {
  if (!incoming.trim() || incoming === outgoing) throw new Error('Вкажіть, хто заходить');
  if (players.some((p) => p.toLowerCase() === incoming.toLowerCase())) throw new Error(`«${incoming}» уже грає в цьому марафоні`);
  if (from < 1 || from > rounds.length) throw new Error('Невірний номер гри');
  return {
    rounds: rounds.map((r, g) => (g + 1 >= from ? r.map((p) => (p === outgoing ? incoming : p)) : r)),
    players: players.map((p) => (p === outgoing ? incoming : p)),
  };
}
