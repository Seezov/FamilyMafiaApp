import { describe, expect, it } from 'vitest';
import { growth, type SeasonDays } from './growth';

const day = (date: string | null, ...slugs: string[]) => ({ date, players: slugs.map((slug) => ({ slug, games: 2 })) });

const seasons: SeasonDays[] = [
  { id: 1, title: 'S1', days: [day(null, 'old')] },
  { id: 2, title: 'S2', days: [
    day('2026-01-03', 'old', 'reg', 'guest1', 'guest2', 'guest3', 'series'),
    day('2026-01-04', 'guest1', 'guest2', 'guest3', 'series'), // the same weekend
    day('2026-01-06', 'reg', 'series'),
    day('2026-01-13', 'reg'),
  ] },
  { id: 3, title: 'S3', days: [day('2026-03-01', 'old', 'fresh'), day('2026-03-10', 'old')] },
];

describe('growth', () => {
  const g = growth(seasons);
  const by = Object.fromEntries(g.newcomers.map((n) => [n.slug, n]));

  it('keeps the starting members out of the newcomers', () => expect(by.old).toBeUndefined());
  it('a weekly regular stays', () => expect(by.reg).toMatchObject({ status: 'stayed', days: 3, back30: true, season: 2 }));
  it('a weekend guest is a one-off who left', () => expect(by.guest1).toMatchObject({ status: 'left', oneOff: true, days: 2 }));
  it('three days within a week is not staying', () => expect(by.series).toMatchObject({ status: 'left', oneOff: false, days: 3 }));
  it('a recent newcomer is still trying', () => expect(by.fresh.status).toBe('trying'));
  it('marks a day with 3+ one-off newcomers as a spike', () =>
    expect(g.spikes).toEqual([{ date: '2026-01-03', season: 2, newcomers: 5, oneOff: 3 }]));
  it('counts active members and their turnover per season', () => {
    expect(g.bySeason.map((s) => [s.newcomers, s.stayed, s.active, s.joinedActive, s.leftActive]))
      .toEqual([[0, 0, 0, 0, 0], [5, 1, 2, 2, 0], [1, 0, 0, 0, 2]]);
  });
  it('follows each cohort through the later seasons', () => {
    expect(g.cohorts.map((c) => [c.id, c.base, c.size, c.after])).toEqual([[1, true, 1, [0, 0, 0]], [2, false, 5, [2, 0]], [3, false, 1, [0]]]);
  });
  it('lists who became active and who dropped out', () => {
    expect(g.moves.map((m) => [m.season, m.kind, m.slug, m.days, m.prevDays]))
      .toEqual([[2, 'joined', 'reg', 3, 0], [2, 'joined', 'series', 3, 0], [3, 'gone', 'reg', 0, 3], [3, 'gone', 'series', 0, 3]]);
  });
});
