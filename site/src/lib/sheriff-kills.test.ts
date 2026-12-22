import { describe, expect, it } from 'vitest';
import type { GameEntry } from './types';
import { sheriffKillTotals, sheriffKills } from './sheriff-kills';

// Seats: 1 me (don), 2 mate (mafia), 3 mafia, 4 sheriff, 5 red (civilian), rest civilians.
const game = (comments: GameEntry['comments'], firstKilled = 4, result: GameEntry['result'] = 'mafia'): GameEntry => ({
  id: '', n: 1, result, firstKilled, comments,
  seats: Array.from({ length: 10 }, (_, i) => ({ n: i + 1, slug: ['me', 'mate', undefined, undefined, 'red'][i],
    role: i === 0 ? 'don' : i < 3 ? 'mafia' : i === 3 ? 'sheriff' : 'civilian' })),
});

describe('sheriffKills', () => {
  it('credits the black seat whose comment says it shot the sheriff', () => {
    const m = sheriffKills([game([{ seats: [1], text: 'Вбив шерифа в динаміку' }]), game([{ seats: [2], text: 'Відстріл в шера' }])]);
    expect(m.get('me')).toEqual({ black: 2, games: 2, mine: 1, mate: 1 });
    expect(m.get('mate')).toEqual({ black: 2, games: 2, mine: 1, mate: 1 });
    expect(m.has('red')).toBe(false);
  });
  it('no kill comment = static shot', () => {
    const m = sheriffKills([game([{ seats: [1], text: 'Прикрив шерифа' }]), game([{ seats: [2], text: 'доїхала в безшерифський, зняла 2 мирних' }])]);
    expect(m.get('me')).toEqual({ black: 2, games: 2, mine: 0, mate: 0 });
  });
  it('every rated black game counts in black; red seats, other first kills, no comments and unrated stay out of games', () => {
    const m = sheriffKills([game([{ seats: [5], text: 'вбив шерифа' }]), game([{ seats: [1], text: 'вбив шерифа' }], 5),
      game([{ seats: [1], text: 'вбив шерифа' }], 4, 'unrated'), game(undefined)]);
    expect(m.get('me')).toEqual({ black: 3, games: 1, mine: 0, mate: 0 });
  });
  it('club totals count games once, found when any black seat is credited', () => {
    expect(sheriffKillTotals([game([{ seats: [1, 2], text: 'вбили шерифа' }]), game([{ seats: [1], text: 'Прикрив шерифа' }]), game(undefined), game(undefined, 4, 'unrated')]))
      .toEqual({ rated: 3, games: 2, found: 1 });
  });
});
