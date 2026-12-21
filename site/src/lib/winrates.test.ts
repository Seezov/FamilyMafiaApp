import { describe, expect, it } from 'vitest';
import type { GameEntry } from './types';
import { blackSeats, seatRoles } from './winrates';

const game = (result: GameEntry['result'], blacks: number[], don = blacks[0], sheriff = 10): GameEntry => ({
  id: '', n: 1, result,
  seats: Array.from({ length: 10 }, (_, i) => ({ n: i + 1, role: i + 1 === don ? 'don' : blacks.includes(i + 1) ? 'mafia' : i + 1 === sheriff ? 'sheriff' : 'civilian' })),
});

describe('winrates', () => {
  const games = [game('mafia', [1, 2, 3]), game('city', [3, 2, 1]), game('mafia', [1, 2, 3]), game('mafia', [4, 5, 6]), game('unrated', [7, 8, 9])];
  it('groups black teams by their seats and drops small combos', () => {
    expect(blackSeats(games, 2)).toEqual([{ seats: [1, 2, 3], games: 3, wins: 2 }]);
    expect(blackSeats(games, 1).map((t) => t.seats.join('·'))).toEqual(['4·5·6', '1·2·3']);
  });
  it('counts a seat\'s side wins per role, rated games only', () => {
    const s = seatRoles(games);
    expect(s[0].don).toEqual({ games: 2, wins: 2 });
    expect(s[0].mafia).toEqual({ games: 1, wins: 0 });
    expect(s[0].civilian).toEqual({ games: 1, wins: 0 });
    expect(s[9].sheriff).toEqual({ games: 4, wins: 1 });
    expect(s[6].civilian.games).toBe(4);
  });
});
