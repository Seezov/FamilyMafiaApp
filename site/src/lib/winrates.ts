// /winrates/: how often a side wins by seat. Rated games only (result city or mafia).
import type { GameEntry } from './types';

export const ROLES = ['civilian', 'sheriff', 'mafia', 'don'] as const;
export type Tally = { games: number; wins: number };
const black = (role: string) => role === 'mafia' || role === 'don';
const rated = (games: GameEntry[]) => games.filter((g) => g.result !== 'unrated' && g.seats.length === 10);

/** seat 1…10 → role → games and wins of that seat's side. */
export function seatRoles(games: GameEntry[]): Record<string, Tally>[] {
  const out = Array.from({ length: 10 }, () => Object.fromEntries(ROLES.map((r) => [r, { games: 0, wins: 0 }])) as Record<string, Tally>);
  for (const g of rated(games)) for (const s of g.seats) {
    const t = out[s.n - 1]?.[s.role];
    if (!t) continue;
    t.games++;
    if ((g.result === 'mafia') === black(s.role)) t.wins++;
  }
  return out;
}

/** Black team's three seats («2·5·8») → games and mafia wins; combos with fewer than `min` games are left out, best first. */
export function blackSeats(games: GameEntry[], min: number): (Tally & { seats: number[] })[] {
  const by = new Map<string, Tally & { seats: number[] }>();
  for (const g of rated(games)) {
    const seats = g.seats.filter((s) => black(s.role)).map((s) => s.n).sort((a, b) => a - b);
    if (seats.length !== 3) continue;
    const k = seats.join('·');
    const t = by.get(k) ?? { seats, games: 0, wins: 0 };
    t.games++;
    if (g.result === 'mafia') t.wins++;
    by.set(k, t);
  }
  return [...by.values()].filter((t) => t.games >= min).sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games);
}
