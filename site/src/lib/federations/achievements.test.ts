import { describe, expect, it } from 'vitest';
import type { FedDoc } from './core';
import type { FedResults } from './games';
import { achievements, annualEntries } from './achievements';
import type { FedTournament } from './games';

const TODAY = '2026-06-10';
const slugOf = (p: string) => p.toLowerCase();
const res = (o: Partial<FedResults>): FedResults => ({ fed: 'eg', tournamentId: '1', name: 'Cup', date: '2026-05-01', personal: [], teams: [], nominations: [], rated: true, stage: false, ...o });
const doc = (links: FedDoc['links']): FedDoc => ({ links, rejected: {} });

describe('achievements', () => {
  it('matches personal, team and nomination rows by id; ignores unlinked people', () => {
    const r = res({
      personal: [{ id: '10', nick: 'x', place: 1 }, { id: '99', nick: 'stranger', place: 2 }],
      teams: [{ place: 3, name: 'Wolves', members: [{ id: '10', nick: 'x' }] }],
      nominations: [{ id: '10', nick: 'x', title: 'Best Don' }],
    });
    const out = achievements([r], doc({ Braun: { eg: ['10'] } }), {}, slugOf, TODAY);
    expect(out.map((a) => [a.kind, a.place, a.title, a.team, a.player, a.slug])).toEqual([
      ['personal', 1, undefined, undefined, 'Braun', 'braun'],
      ['team', 3, undefined, 'Wolves', 'Braun', 'braun'],
      ['nomination', undefined, 'Best Don', undefined, 'Braun', 'braun'],
    ]);
  });

  it('matches fiim people without an id by nick', () => {
    const r = res({ fed: 'fiim', personal: [{ nick: 'БРАУН', place: 2 }, { nick: 'Other', place: 3 }] });
    const out = achievements([r], doc({ Braun: { fiim: ['7'] } }), { '7': 'Браун' }, slugOf, TODAY);
    expect(out).toHaveLength(1);
    expect(out[0].place).toBe(2);
  });

  it('does not nick-match other federations', () => {
    const r = res({ personal: [{ nick: 'Braun', place: 1 }] });
    expect(achievements([r], doc({ Braun: { eg: ['10'] } }), { '10': 'Braun' }, slugOf, TODAY)).toEqual([]);
  });

  it('gives one row when two linked profiles of a federation are in the same result', () => {
    const r = res({ personal: [{ id: '10', nick: 'a', place: 1 }, { id: '11', nick: 'b', place: 1 }] });
    expect(achievements([r], doc({ Braun: { eg: ['10', '11'] } }), {}, slugOf, TODAY)).toHaveLength(1);
  });

  it('sorts newest first', () => {
    const a = res({ tournamentId: '1', date: '2026-01-01', personal: [{ id: '10', nick: 'x', place: 1 }] });
    const b = res({ tournamentId: '2', date: '2026-06-01', personal: [{ id: '10', nick: 'x', place: 2 }] });
    expect(achievements([a, b], doc({ Braun: { eg: ['10'] } }), {}, slugOf, TODAY).map((x) => x.tournamentId)).toEqual(['2', '1']);
  });

  it('matches a fiim nick by its bracket part either way round', () => {
    const r = res({ fed: 'fiim', personal: [{ nick: 'Braun (Браун)', place: 1 }] });
    const out = achievements([r], doc({ Braun: { fiim: ['7'] } }), { '7': 'Браун' }, slugOf, TODAY);
    expect(out).toHaveLength(1);
    const r2 = res({ fed: 'fiim', personal: [{ nick: 'Браун', place: 1 }] });
    expect(achievements([r2], doc({ Braun: { fiim: ['7'] } }), { '7': 'Braun (Браун)' }, slugOf, TODAY)).toHaveLength(1);
  });

  it('skips results of a tournament that is not over: no date, today or later', () => {
    const row = [{ id: '10', nick: 'x', place: 1 }];
    const rs = [res({ tournamentId: '1', date: '', personal: row }), res({ tournamentId: '2', date: TODAY, personal: row }),
      res({ tournamentId: '3', date: '2026-06-11', personal: row }), res({ tournamentId: '4', date: '2026-06-09', personal: row })];
    expect(achievements(rs, doc({ Braun: { eg: ['10'] } }), {}, slugOf, TODAY).map((x) => x.tournamentId)).toEqual(['4']);
  });

  it('skips unrated tournaments and series stages; a file without the flags counts', () => {
    const row = [{ id: '10', nick: 'x', place: 1 }];
    const { rated: _r, stage: _s, ...old } = res({ tournamentId: '4', personal: row });
    const rs = [res({ tournamentId: '1', rated: false, personal: row }), res({ tournamentId: '2', stage: true, personal: row }),
      res({ tournamentId: '3', personal: row }), old as FedResults];
    expect(achievements(rs, doc({ Braun: { eg: ['10'] } }), {}, slugOf, TODAY).map((x) => x.tournamentId)).toEqual(['3', '4']);
  });

  it('lists club players in year-end tournaments: by seat id, or by the owner of a fiim page', () => {
    const game = (id: string) => ({ key: 'a', result: 'city' as const, seats: [{ seat: 1, nick: 'x', fedPlayerId: id, role: 'citizen' as const }] });
    const t = (o: Partial<FedTournament>): FedTournament => ({ fed: 'eg', tournamentId: '1', name: 'Cup', dateFrom: '2025-01-25', dateTo: '2025-01-26', games: [], ...o });
    const out = annualEntries([
      { t: t({ tournamentId: '383', name: 'Top-10 EG Ukraine', games: [game('10'), game('99')] }) },
      { t: t({ tournamentId: '5', name: 'Ordinary Cup', games: [game('10')] }) },
      { t: t({ fed: 'fiim', tournamentId: '3120', name: 'GRANDMASTERS 2023', games: [game('x')] }), owner: '7' },
      { t: t({ fed: 'fiim', tournamentId: '2143', name: 'Masters UA 2021' }), owner: '7' }, // no games: a duplicate
      { t: t({ tournamentId: '13', name: 'Top-10 BB Feb', games: [game('10')] }) }, // a club's monthly top
      { t: t({ fed: 'imafia', tournamentId: '9', name: 'Imafia Final 2025', games: [game('10')] }) },
    ], doc({ Braun: { eg: ['10'], fiim: ['7'] } }), slugOf);
    expect(out.map((a) => [a.fed, a.tournamentId, a.player, a.kind])).toEqual([['eg', '383', 'Braun', 'annual'], ['fiim', '3120', 'Braun', 'annual']]);
  });
});
