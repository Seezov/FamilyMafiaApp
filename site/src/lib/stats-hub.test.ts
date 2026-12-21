import { describe, expect, it } from 'vitest';
import { mostSeasons, playersIn, topRow } from './stats-hub';
import type { SiteTable } from './types';

const table = (over: Partial<SiteTable>): SiteTable => ({
  columns: [{ label: 'Player', numeric: false }, { label: 'Pts', numeric: true }],
  rows: [[{ t: 'A' }, { t: '5', s: 5 }], [{ t: 'B' }, { t: '9', s: 9 }], [{ t: 'C' }, { t: '2', s: 2 }]],
  sortColumn: 1, desc: true, showRank: true, ...over,
});

describe('topRow', () => {
  it('picks by sortColumn desc', () => {
    expect(topRow(table({}))).toEqual({ name: 'B', value: '9' });
  });
  it('ascending', () => {
    expect(topRow(table({ desc: false }))).toEqual({ name: 'C', value: '2' });
  });
  it('empty → undefined', () => {
    expect(topRow(table({ rows: [] }))).toBeUndefined();
  });
  it('undefined → undefined', () => {
    expect(topRow(undefined)).toBeUndefined();
  });
});

describe('mostSeasons', () => {
  it('ignores 0-game seasons, ties go to the first', () => {
    const tl = (...g: number[]) => g.map((games) => ({ games }));
    expect(mostSeasons([
      { slug: 'a', name: 'A', timeline: tl(1, 0, 0) },
      { slug: 'b', name: 'B', timeline: tl(2, 3, 0) },
      { slug: 'c', name: 'C', timeline: tl(1, 1, 0) },
    ])).toEqual({ name: 'B', seasons: 2 });
  });
});

describe('playersIn', () => {
  it('counts only that season with games', () => {
    expect(playersIn(2, [
      [{ seasonId: 1, games: 4 }, { seasonId: 2, games: 1 }],
      [{ seasonId: 2, games: 0 }],
      [{ seasonId: 2, games: 7 }],
    ])).toBe(2);
  });
});
