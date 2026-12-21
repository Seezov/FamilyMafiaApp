import { describe, expect, it } from 'vitest';
import { joinNames, mostSeasons, playersIn, topRow } from './stats-hub';
import type { SiteTable } from './types';

const table = (over: Partial<SiteTable>): SiteTable => ({
  columns: [{ label: 'Player', numeric: false }, { label: 'Pts', numeric: true }],
  rows: [[{ t: 'A' }, { t: '5', s: 5 }], [{ t: 'B' }, { t: '9', s: 9 }], [{ t: 'C' }, { t: '2', s: 2 }]],
  sortColumn: 1, desc: true, showRank: true, ...over,
});

describe('topRow', () => {
  it('picks by sortColumn desc', () => {
    expect(topRow(table({}))).toMatchObject({ name: 'B', value: '9', entries: [{ name: 'B' }] });
  });
  it('ascending', () => {
    expect(topRow(table({ desc: false }))).toMatchObject({ name: 'C', value: '2' });
  });
  it('returns the cell link', () => {
    const t = table({ rows: [[{ t: 'B', link: 'b-slug' }, { t: '9', s: 9 }]] });
    expect(topRow(t)).toMatchObject({ name: 'B', link: 'b-slug' });
  });
  it('lists every row tied on the sort value', () => {
    const t = table({ rows: [[{ t: 'A' }, { t: '9', s: 9 }], [{ t: 'B', link: 'b' }, { t: '9', s: 9 }], [{ t: 'C' }, { t: '2', s: 2 }]] });
    expect(topRow(t)?.entries).toEqual([{ name: 'A', link: undefined }, { name: 'B', link: 'b' }]);
  });
  it('ties on t when there is no s', () => {
    const t = table({ rows: [[{ t: 'A' }, { t: '7' }], [{ t: 'B' }, { t: '7' }], [{ t: 'C' }, { t: '3' }]] });
    expect(topRow(t)?.entries.map((e) => e.name)).toEqual(['A', 'B']);
  });
  it('empty → undefined', () => {
    expect(topRow(table({ rows: [] }))).toBeUndefined();
  });
  it('undefined → undefined', () => {
    expect(topRow(undefined)).toBeUndefined();
  });
});

describe('mostSeasons', () => {
  it('ignores 0-game seasons, counts distinct seasons', () => {
    const tl = (...g: number[]) => g.map((games) => ({ games }));
    expect(mostSeasons([
      { slug: 'a', name: 'A', timeline: tl(1, 0, 0) },
      { slug: 'b', name: 'B', timeline: tl(2, 3, 0) },
      { slug: 'c', name: 'C', timeline: tl(1, 1, 0) },
    ])).toEqual({ name: 'B', names: ['B', 'C'], seasons: 2 });
  });
  it('returns every tied name', () => {
    const tl = (...g: number[]) => g.map((games) => ({ games }));
    expect(mostSeasons([
      { slug: 'a', name: 'A', timeline: tl(1, 1) },
      { slug: 'b', name: 'B', timeline: tl(2, 3) },
      { slug: 'c', name: 'C', timeline: tl(0, 1) },
    ])?.names).toEqual(['A', 'B']);
  });
});

describe('joinNames', () => {
  it('formats 1, 2 and 3+ names', () => {
    expect(joinNames(['A'])).toBe('A');
    expect(joinNames(['A', 'B'])).toBe('A і B');
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B і C');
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
