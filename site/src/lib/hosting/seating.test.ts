import { describe, expect, it } from 'vitest';
import { extraRound, parseSeriesRest, seating, seatingTable, seriesGameLabel, substitute } from './seating';

const P = Array.from({ length: 10 }, (_, i) => `P${i + 1}`);
// Deterministic rand so a failure reproduces.
const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

describe('seating', () => {
  it('every game seats all 10 players once', () => {
    for (const g of seating(P, 12, seeded(7))) expect([...g].sort()).toEqual([...P].sort());
  });
  it('in 10 games each player sits on each seat exactly once', () => {
    const s = seating(P, 10, seeded(42));
    for (const p of P) expect(new Set(s.map((g) => g.indexOf(p))).size).toBe(10);
  });
  it('fewer games: seats still never repeat for a player', () => {
    const s = seating(P, 6, seeded(3));
    expect(s).toHaveLength(6);
    for (const p of P) expect(new Set(s.map((g) => g.indexOf(p))).size).toBe(6);
  });
  it('needs exactly 10 players', () => expect(() => seating(P.slice(0, 9), 5)).toThrow());
  it('labels a game', () => expect(seriesGameLabel('marathon', 3)).toBe('Марафон · гра 3'));
  it('adds a game with a new seat for everyone in the block, then starts a new block', () => {
    let rounds = seating(P.slice(0, 10), 4);
    for (let g = 4; g < 12; g++) rounds = [...rounds, extraRound(rounds, P.slice(0, 10))];
    for (const p of P) expect(new Set(rounds.slice(0, 10).map((r) => r.indexOf(p))).size).toBe(10);
    expect(rounds.slice(10).every((r) => new Set(r).size === 10)).toBe(true);
  });
  it('a substitute inherits the seats of the player they replaced', () => {
    const players = P.slice(0, 10);
    const s = substitute(seating(players, 3), players, players[0], 'New', 2);
    const next = extraRound(s.rounds, s.players, [{ out: players[0], in: 'New', from: 2 }]);
    const had = s.rounds.map((r) => r.findIndex((p) => p === players[0] || p === 'New'));
    expect(had).not.toContain(next.indexOf('New'));
    expect(new Set(next).size).toBe(10);
  });
  it('refuses a 21st game', () => expect(() => extraRound(seating(P.slice(0, 10), 20), P.slice(0, 10))).toThrow());
  it('labels a minicap game', () => expect(seriesGameLabel('minicap', 2)).toBe('Мінікап · гра 2'));
});

describe('substitute', () => {
  const r = seating(P, 4, seeded(5));
  it('the new player takes the seats of the one who left, from that game on', () => {
    const s = substitute(r, P, 'P3', 'Z', 3);
    expect(s.rounds[0]).toEqual(r[0]);
    expect(s.rounds[1]).toEqual(r[1]);
    expect(s.rounds[2].indexOf('Z')).toBe(r[2].indexOf('P3'));
    expect(s.rounds[3].includes('P3')).toBe(false);
    expect(s.players).toContain('Z');
  });
  it('refuses someone already playing, an empty name or a wrong game', () => {
    expect(() => substitute(r, P, 'P3', 'p4', 1)).toThrow('уже грає');
    expect(() => substitute(r, P, 'P3', ' ', 1)).toThrow();
    expect(() => substitute(r, P, 'P3', 'Z', 5)).toThrow();
  });
});

describe('parseSeriesRest', () => {
  it('reads a Firestore REST list, skips foreign docs, sorts by date', () => {
    const s = (v: string) => ({ stringValue: v });
    const list = (vs: object[]) => ({ arrayValue: { values: vs } });
    const json = { documents: [
      { fields: { type: s('marathon'), date: s('2026-12-19'), players: list([s('A')]),
        rounds: list([{ mapValue: { fields: { seats: list([s('A'), s('B')]) } } }]),
        subs: list([{ mapValue: { fields: { out: s('B'), in: s('C'), from: { integerValue: '5' } } } }]) } },
      { fields: { type: s('cup') } },
      { fields: { type: s('series'), date: s('2026-12-01') } },
    ] };
    expect(parseSeriesRest(json)).toEqual([
      { type: 'series', date: '2026-12-01', players: [], rounds: [], subs: [] },
      { type: 'marathon', date: '2026-12-19', players: ['A'], rounds: [['A', 'B']], subs: [{ out: 'B', in: 'C', from: 5 }] },
    ]);
    expect(parseSeriesRest({})).toEqual([]);
  });
});

describe('seatingTable', () => {
  it('puts seats in rows and games in columns', () => {
    const rounds = [Array.from({ length: 10 }, (_, i) => `a${i + 1}`), Array.from({ length: 10 }, (_, i) => `b${i + 1}`)];
    const html = seatingTable(rounds);
    expect(html).toContain('<th>Гра 2</th>');
    expect(html).toContain('<tr><th>3</th><td data-p="a3">a3</td><td data-p="b3">b3</td></tr>');
  });
});
