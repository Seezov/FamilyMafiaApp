import { describe, expect, it } from 'vitest';
import type { GameEntry } from '../types';
import { yearInReview } from './year';

const game = (result: GameEntry['result'], seats: [string, string, boolean][], extra: Partial<GameEntry> = {}): GameEntry =>
  ({ id: 'x', n: 1, result, seats: seats.map(([slug, role, won], i) => ({ n: i + 1, slug, player: slug.toUpperCase(), role, won })), ...extra });

const days = [
  { date: '2025-12-30', games: [game('city', [['old', 'civilian', true]])] },
  { date: null, games: [game('city', [['nodate', 'civilian', true]])] },
  { date: '2026-03-01', games: [game('mafia', [['b', 'mafia', true], ['c', 'sheriff', false]], { host: 'H' }), game('unrated', [['c', 'mafia', true]])] },
  { date: '2026-01-10', games: [
    game('city', [['a', 'civilian', true], ['b', 'mafia', false], ['old', 'civilian', true]], { host: 'H', firstKilled: 2 }),
    game('mafia', [['a', 'civilian', false], ['b', 'don', true]], { host: 'G' }),
    game('mafia', [['a', 'civilian', false], ['b', 'don', true]]),
  ] },
];

describe('yearInReview', () => {
  const r = yearInReview(days, 2026);
  it('counts only dated games of the year', () => {
    expect(r).toMatchObject({ games: 5, evenings: 2, players: 4, newPlayers: 3, cityWins: 1, mafiaWins: 3 });
    expect(r.busiestEvening).toEqual({ date: '2026-01-10', players: 3 });
    expect(r.topMonth).toEqual({ month: 1, evenings: 1 });
    expect(r.topHost).toEqual({ name: 'H', n: 2 });
  });
  it('picks leaders in game order (days sorted by date)', () => {
    expect(r.mostGames).toMatchObject({ slug: 'b', n: 4 });
    expect(r.mostRedWins).toMatchObject({ slug: 'a', n: 1 });
    expect(r.mostBlackWins).toMatchObject({ slug: 'b', n: 3 }); // c's unrated win is not counted
    expect(r.longestStreak).toMatchObject({ slug: 'b', n: 3 });
    expect(r.mostFirstKilled).toMatchObject({ slug: 'b', n: 1 });
    expect(r.topPair).toMatchObject({ a: { slug: 'a' }, b: { slug: 'b' }, n: 3 });
    expect(r.bestWinRate).toBeUndefined(); // nobody has 50 games
  });
  it('is empty for a year without games', () => {
    expect(yearInReview([], 2026)).toMatchObject({ games: 0, evenings: 0, mostGames: undefined, busiestEvening: undefined });
  });
});
