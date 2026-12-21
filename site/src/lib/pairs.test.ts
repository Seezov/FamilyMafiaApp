import { describe, expect, it } from 'vitest';
import { pairs } from './pairs';

describe('pairs', () => {
  const p = pairs([['a', 'b', 'c'], ['a', 'b'], ['b', 'c'], ['a', 'a', 'd']], 2, 2);
  it('ranks pairs by games together', () => {
    expect(p.top).toEqual([['a', 'b', 2], ['b', 'c', 2]]);
  });
  it('lists partners per player, counts a duplicate seat once', () => {
    expect(p.by.a).toEqual([3, [['b', 2], ['c', 1]]]);
    expect(p.by.d).toEqual([1, [['a', 1]]]);
  });
});
