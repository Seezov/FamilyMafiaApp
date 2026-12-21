import { describe, expect, it } from 'vitest';
import type { GameEntry } from './types';
import { firstKillDons, topDons } from './first-kill-dons';

const game = (don: string, firstKilled: number | undefined, result: GameEntry['result'] = 'city'): GameEntry => ({
  id: '', n: 1, result, firstKilled,
  seats: Array.from({ length: 10 }, (_, i) => ({ n: i + 1, slug: i === 0 ? 'me' : i === 1 ? don : i === 2 ? 'blackMe' : undefined,
    role: i === 1 ? 'don' : i === 2 || i === 3 ? 'mafia' : i === 4 ? 'sheriff' : 'civilian' })),
});

describe('firstKillDons', () => {
  const m = firstKillDons([game('d1', 1), game('d1', 5), game('d1', 1), game('d2', 1), game('d2', 6), game('d2', 1, 'unrated'), game('d3', undefined)]);
  it('counts red games under each don and first kills, rated only', () => {
    expect(m.get('me')?.get('d1')).toEqual({ games: 3, kills: 2 });
    expect(m.get('me')?.get('d2')).toEqual({ games: 2, kills: 1 });
    expect(m.get('me')?.has('d3')).toBe(false);
    expect(m.has('blackMe')).toBe(false);
  });
  it('ranks by kill share above the minimum', () => {
    expect(topDons(m.get('me'), 2, 10).map(([d]) => d)).toEqual(['d1', 'd2']);
    expect(topDons(m.get('me'), 3, 10).map(([d]) => d)).toEqual(['d1']);
  });
});
