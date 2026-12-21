import { describe, expect, it } from 'vitest';
import { SEASONS, seasonOn } from './themes';

const at = (s: string) => seasonOn(SEASONS, new Date(`${s}T12:00:00`))?.id;

describe('seasonOn', () => {
  it('covers the new year across the year boundary', () => {
    expect(at('2026-12-14')).toBeUndefined();
    expect(at('2026-12-15')).toBe('newyear');
    expect(at('2026-12-31')).toBe('newyear');
    expect(at('2027-01-01')).toBe('newyear');
    expect(at('2027-01-14')).toBe('newyear');
    expect(at('2027-01-15')).toBeUndefined();
  });
  it('handles a window inside one year', () => {
    const s = [{ id: 'love', from: '02-10', to: '02-14' }];
    expect(seasonOn(s, new Date('2027-02-12T12:00:00'))?.id).toBe('love');
    expect(seasonOn(s, new Date('2027-02-15T12:00:00'))).toBeUndefined();
  });
});
