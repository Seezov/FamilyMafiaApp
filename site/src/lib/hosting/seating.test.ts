import { describe, expect, it } from 'vitest';
import { seating, seriesGameLabel, substitute } from './seating';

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
