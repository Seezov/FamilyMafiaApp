import { describe, expect, it } from 'vitest';
import { canEditCard, editHref, findByCardId, parseCardId } from './edit-link';

const g = (date: string, table: number, gameNumber: number) => ({ date, table, gameNumber, id: `${date}/${table}/${gameNumber}` });

describe('edit link', () => {
  it('parses a card id', () => {
    expect(parseCardId('g-2026-12-05-2-3')).toEqual({ date: '2026-12-05', table: 2, n: 3 });
    expect(parseCardId('g-x-4')).toBeNull();
  });
  it('finds the n-th game of the date and table by gameNumber, like the cards', () => {
    const games = [g('2026-12-05', 1, 4), g('2026-12-05', 1, 2), g('2026-12-05', 2, 1), g('2026-12-06', 1, 1)];
    expect(findByCardId(games, 'g-2026-12-05-1-2')?.id).toBe('2026-12-05/1/4');
    expect(findByCardId(games, 'g-2026-12-05-2-1')?.id).toBe('2026-12-05/2/1');
    expect(findByCardId(games, 'g-2026-12-05-1-3')).toBeNull();
  });
  it('admins edit any hosted game, hosts their own, nobody the sheet seasons', () => {
    expect(canEditCard({ host: 'A', admin: true }, 'B', 32)).toBe(true);
    expect(canEditCard({ host: 'A', admin: false }, 'A', 32)).toBe(true);
    expect(canEditCard({ host: 'A', admin: false }, 'B', 32)).toBe(false);
    expect(canEditCard({ host: null, admin: false }, 'A', 32)).toBe(false);
    expect(canEditCard({ host: 'A', admin: true }, 'A', 31)).toBe(false);
  });
  it('links to /host/', () => expect(editHref('/', 32, 'g-2026-12-05-1-2')).toBe('/host/?season=32&edit=g-2026-12-05-1-2'));
});
