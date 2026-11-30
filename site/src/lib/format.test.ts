import { describe, expect, it } from 'vitest';
import { monthSpan, pct, ukCount, wrTone } from './format';

describe('format', () => {
  it('formats percentages', () => {
    expect(pct(0.546)).toBe('55%');
    expect(pct(0.6123, 1)).toBe('61.2%');
  });
  it('rounds to one decimal before applying the 50 / 35 thresholds, like the app', () => {
    expect(wrTone(0.5)).toBe('good');
    expect(wrTone(0.4996)).toBe('good');
    expect(wrTone(0.3496)).toBe('mid');
    expect(wrTone(0.349)).toBe('low');
    expect(wrTone(undefined)).toBeUndefined();
  });
  it('counts in Ukrainian: 1 гра, 2–4 гри, 5+ ігор, teens always ігор', () => {
    const games = ['гра', 'гри', 'ігор'] as const;
    expect([1, 2, 4, 5, 11, 12, 14, 15, 21, 22, 25, 111].map((n) => ukCount(n, games))).toEqual([
      '1 гра', '2 гри', '4 гри', '5 ігор', '11 ігор', '12 ігор', '14 ігор', '15 ігор',
      '21 гра', '22 гри', '25 ігор', '111 ігор',
    ]);
  });
});

describe('monthSpan', () => {
  it('names the season of the year the games are in', () => {
    expect(monthSpan(['2026-09-01', '2026-11-26', null])).toBe('вересень — листопад 2026');
    expect(monthSpan(['2025-12-02', '2026-02-20'], true)).toBe('груд 2025 — лют 2026');
    expect(monthSpan(['2026-10-05'], true)).toBe('вер — лист 2026');
    expect(monthSpan([null])).toBe('');
  });
  it('ignores a few games outside the season and typo dates', () => {
    const autumn = Array.from({ length: 10 }, (_, i) => `2022-${String(9 + (i % 3)).padStart(2, '0')}-10`);
    expect(monthSpan(['0202-12-11', '2022-08-30', '2023-05-11', ...autumn], true)).toBe('вер — лист 2022');
  });
  it('keeps a long season that spans two seasons of the year', () => {
    expect(monthSpan(['2020-03-01', '2020-04-01', '2020-06-01', '2020-07-01', '2020-08-01'], true)).toBe('бер — серп 2020');
  });
});
