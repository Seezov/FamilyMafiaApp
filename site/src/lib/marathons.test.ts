import { describe, expect, it } from 'vitest';
import { eveningRows } from './evening';
import { annualResults, marathons } from './marathons';
import type { GameEntry, GamesData } from './types';

const game = (label: string | undefined, seats: [string, number, boolean?][]): GameEntry => ({
  id: label ?? 'x', n: 1, result: 'city', label,
  seats: seats.map(([k, total, won], i) => ({ n: i + 1, role: 'civilian', key: k, slug: k === 'Гість' ? undefined : k, player: k, total, won })),
});

const data: GamesData = {
  season: 32, autoLabel: 'ОП', players: [], hosts: [],
  days: [
    { date: '2026-12-05', games: [
      game('Марафон · гра 1', [['a', 1.3, true], ['b', 0.2], ['Гість', 1, true]]),
      game('Марафон · гра 2', [['a', 0], ['b', 1.4, true], ['c', 1, true]]),
      game(undefined, [['a', 5, true]]), // an ordinary game the same evening
      game('Серія · гра 1', [['d', 1, true]]),
    ] },
    { date: '2026-12-03', games: [game('Мінікап', [['a', 1, true]])] },
  ],
};

describe('marathons', () => {
  const [m, s] = marathons([data]);
  it('groups the labelled games of an evening by kind, ignoring other games', () => {
    expect([m.kind, m.games, s.kind, s.games]).toEqual(['Марафон', 2, 'Серія', 1]);
    expect(marathons([data])).toHaveLength(2);
  });
  it('ranks a minicap labelled from the seating; a bare «Мінікап» label is not one', () => {
    const mc: GamesData = { ...data, days: [{ date: '2026-12-26', games: [
      game('Мінікап · гра 1', [['a', 1, true], ['b', 0]]), game('Мінікап · гра 2', [['a', 0], ['b', 1.5, true]]),
    ] }] };
    const [x] = marathons([mc]);
    expect([x.kind, x.games, x.prizes[0].players[0].name]).toEqual(['Мінікап', 2, 'b']);
  });
  it('sums «Разом», guests are left out', () => {
    expect(m.standings.map((r) => [r.key, r.total, r.wins, r.games])).toEqual([['b', 1.6, 1, 2], ['a', 1.3, 1, 2], ['c', 1, 1, 1]]);
  });
});

describe('equal points', () => {
  // The 27.12.2026 minicap: both on 3.2, Мідас with 3 wins, Kulav with more Доп.
  it('go to more Доп, not more wins, in the standings, prizes and the evening table', () => {
    const g = (seats: [string, number, number, boolean][]): GameEntry => ({ id: 'x', n: 1, result: 'city', label: 'Мінікап · гра 1',
      seats: seats.map(([k, total, add, won], i) => ({ n: i + 1, role: 'civilian', key: k, slug: k, player: k, total, add, won })) });
    const games = [g([['midas', 2, 0.5, true], ['kulav', 1.8, 0.8, true]]), g([['midas', 1.2, 0.6, true], ['kulav', 1.4, 0.6, false]])];
    const [m] = marathons([{ season: 32, autoLabel: 'ОП', players: [], hosts: [], days: [{ date: '2026-12-27', games }] }]);
    expect(m.standings.map((r) => [r.key, r.total])).toEqual([['kulav', 3.2], ['midas', 3.2]]);
    expect(m.prizes[0].players[0].name).toBe('kulav');
    expect(eveningRows(games).map((r) => r.key)).toEqual(['kulav', 'midas']);
  });
});

describe('marathon stat columns', () => {
  it('sums Доп + АД, ОП, protocol, minuses and first-night kills per player', () => {
    const g = (seat: Partial<GameEntry['seats'][number]>, firstKilled?: number): GameEntry => ({
      id: 'x', n: 1, result: 'city', label: 'Марафон · гра 1', firstKilled,
      seats: [{ n: 1, role: 'civilian', key: 'a', slug: 'a', player: 'a', ...seat }],
    });
    const [m] = marathons([{ season: 32, autoLabel: 'ОП', players: [], hosts: [], days: [{ date: '2026-12-19', games: [
      g({ add: 0.3, ad: 0.2, bm: 0.4, pen: -0.5, prAdd: 0.1, prPen: -0.2 }, 1),
      g({ add: 0.1, pen: -0.3 }, 1),
      g({}, 5),
    ] }] }]);
    const r = m.standings[0];
    expect([r.add, r.bm, r.pr, r.minus, r.firstKilled, m.autoLabel]).toEqual([0.6, 0.4, 0.1, -1, 2, 'ОП']);
  });
});

describe('marathon СІ', () => {
  it('tops each lost first-kill game up to the average of red games survived', () => {
    const seat = (role: string, extra: Partial<GameEntry['seats'][number]>) => ({ n: 1, role, key: 'a', slug: 'a', player: 'a', ...extra });
    const g = (s: GameEntry['seats'][number], firstKilled?: number): GameEntry =>
      ({ id: 'x', n: 1, result: 'city', label: 'Марафон · гра 1', firstKilled, seats: [s] });
    const [m] = marathons([{ season: 32, autoLabel: 'ОП', players: [], hosts: [], days: [{ date: '2026-12-19', games: [
      g(seat('civilian', { add: 0.6, ad: 1 })), // red, survived: 0.6 (АД left out)
      g(seat('sheriff', { add: 0.4, pen: -0.2 })), // red, survived: 0.2 → average 0.4
      g(seat('civilian', { add: 0.1 }), 1), // killed first, lost: 0.4 − 0.1
      g(seat('civilian', { pen: -0.5 }), 1), // killed first, lost, penalised: full 0.4
      g(seat('civilian', { add: 0.9, won: true }), 1), // killed first but won: nothing
      g(seat('mafia', { add: 0.5 })), // black: not in the average
    ] }] }]);
    expect(m.standings[0].ci).toBe(0.7);
  });
});

describe('marathon prize places', () => {
  it('sums the players who shared a seat, then takes the top 3', () => {
    const g = (seats: [string, number][]): GameEntry => ({ id: 'x', n: 1, result: 'city', label: 'Марафон · гра 1',
      seats: seats.map(([k, total], i) => ({ n: i + 1, role: 'civilian', key: k, slug: k, player: k, total })) });
    const [m] = marathons([{ season: 32, autoLabel: 'ОП', players: [], hosts: [], days: [{ date: '2026-12-19', games: [
      g([['a', 2], ['b', 1.5], ['c', 0.9], ['v', 1], ['d', 1]]),
      g([['a', 2], ['b', 1.5], ['c', 0.9], ['s', 1], ['d', 0.2]]),
    ] }] }]);
    expect(m.prizes.map((p) => [p.players.map((x) => x.name).join(' / '), p.total])).toEqual([['a', 4], ['b', 3], ['s / v', 2]]);
    expect(m.standings.map((r) => r.key)).toEqual(['a', 'b', 'c', 'd', 's', 'v']);
    // Annual rating: both halves of the shared seat take its place; the rest move down behind it.
    expect(annualResults(m)).toEqual([
      { player: 'a', place: 1 }, { player: 'b', place: 2 }, { player: 's', place: 3 }, { player: 'v', place: 3 },
      { player: 'c', place: 4 }, { player: 'd', place: 5 },
    ]);
  });
});
