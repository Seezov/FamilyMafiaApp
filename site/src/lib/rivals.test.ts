import { describe, expect, it } from 'vitest';
import type { GameEntry } from './types';
import { GROUPS, pack, rivalStats, top } from './rivals';

// Players a=0, b=1, c=2; others are guests.
const game = (result: GameEntry['result'], roles: Record<string, string>): GameEntry => ({
  id: '', n: 1, result,
  seats: Array.from({ length: 10 }, (_, i) => {
    const slug = ['a', 'b', 'c'][i];
    return { n: i + 1, slug, role: (slug && roles[slug]) ?? (i < 6 ? 'civilian' : 'mafia') };
  }),
});
const ids: Record<string, number> = { a: 0, b: 1, c: 2 };
const games = pack([
  game('city', { a: 'civilian', b: 'civilian', c: 'mafia' }),
  game('mafia', { a: 'civilian', b: 'don', c: 'mafia' }),
  game('mafia', { a: 'mafia', b: 'mafia', c: 'sheriff' }),
  game('unrated', { a: 'civilian', b: 'civilian', c: 'civilian' }),
], (s) => ids[s]);
const list = (key: string) => GROUPS.flatMap((g) => g.lists).find((l) => l.key === key)!;

describe('rivals', () => {
  const st = rivalStats(games, 0);
  it('splits games by both colours, rated only', () => {
    expect(games).toHaveLength(3);
    expect(st.get(1)).toEqual({ rr: { g: 1, w: 1 }, rb: { g: 1, w: 0 }, bb: { g: 1, w: 1 }, br: { g: 0, w: 0 } });
    expect(st.get(2)).toEqual({ rr: { g: 0, w: 0 }, rb: { g: 2, w: 1 }, bb: { g: 0, w: 0 }, br: { g: 1, w: 1 } });
  });
  it('ranks counts and drops percentages under the minimum', () => {
    expect(top(st, list('games'), 10, 0).map((r) => [r[0], r[1]])).toEqual([[1, 3], [2, 3]]);
    expect(top(st, list('diffL'), 10, 0).map((r) => [r[0], r[1]])).toEqual([[2, 1], [1, 1]]); // tie: more games first
    expect(top(st, list('rbW'), 10, 2).map((r) => [r[0], r[1]])).toEqual([[2, 0.5]]);
    expect(top(st, list('rbW'), 10, 3)).toEqual([]);
    expect(top(st, list('wins'), 10, 3).map((r) => [r[0], r[1]])).toEqual([[1, 2 / 3], [2, 2 / 3]]);
    expect(top(st, list('losses'), 10, 4)).toEqual([]);
  });
});
