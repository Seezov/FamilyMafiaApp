import { describe, expect, it } from 'vitest';
import type { FedDoc } from './core';
import type { FedResults } from './games';
import { achievements } from './achievements';

const slugOf = (p: string) => p.toLowerCase();
const res = (o: Partial<FedResults>): FedResults => ({ fed: 'eg', tournamentId: '1', name: 'Cup', date: '2026-05-01', personal: [], teams: [], nominations: [], ...o });
const doc = (links: FedDoc['links']): FedDoc => ({ links, rejected: {} });

describe('achievements', () => {
  it('matches personal, team and nomination rows by id; ignores unlinked people', () => {
    const r = res({
      personal: [{ id: '10', nick: 'x', place: 1 }, { id: '99', nick: 'stranger', place: 2 }],
      teams: [{ place: 3, name: 'Wolves', members: [{ id: '10', nick: 'x' }] }],
      nominations: [{ id: '10', nick: 'x', title: 'Best Don' }],
    });
    const out = achievements([r], doc({ Braun: { eg: ['10'] } }), {}, slugOf);
    expect(out.map((a) => [a.kind, a.place, a.title, a.team, a.player, a.slug])).toEqual([
      ['personal', 1, undefined, undefined, 'Braun', 'braun'],
      ['team', 3, undefined, 'Wolves', 'Braun', 'braun'],
      ['nomination', undefined, 'Best Don', undefined, 'Braun', 'braun'],
    ]);
  });

  it('matches fiim people without an id by nick', () => {
    const r = res({ fed: 'fiim', personal: [{ nick: 'БРАУН', place: 2 }, { nick: 'Other', place: 3 }] });
    const out = achievements([r], doc({ Braun: { fiim: ['7'] } }), { '7': 'Браун' }, slugOf);
    expect(out).toHaveLength(1);
    expect(out[0].place).toBe(2);
  });

  it('does not nick-match other federations', () => {
    const r = res({ personal: [{ nick: 'Braun', place: 1 }] });
    expect(achievements([r], doc({ Braun: { eg: ['10'] } }), { '10': 'Braun' }, slugOf)).toEqual([]);
  });

  it('gives one row when two linked profiles of a federation are in the same result', () => {
    const r = res({ personal: [{ id: '10', nick: 'a', place: 1 }, { id: '11', nick: 'b', place: 1 }] });
    expect(achievements([r], doc({ Braun: { eg: ['10', '11'] } }), {}, slugOf)).toHaveLength(1);
  });

  it('sorts newest first', () => {
    const a = res({ tournamentId: '1', date: '2026-01-01', personal: [{ id: '10', nick: 'x', place: 1 }] });
    const b = res({ tournamentId: '2', date: '2026-06-01', personal: [{ id: '10', nick: 'x', place: 2 }] });
    expect(achievements([a, b], doc({ Braun: { eg: ['10'] } }), {}, slugOf).map((x) => x.tournamentId)).toEqual(['2', '1']);
  });
});
