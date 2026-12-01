import { describe, expect, it } from 'vitest';
import { seating, seriesGameLabel } from './seating';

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
