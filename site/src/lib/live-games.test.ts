import { describe, expect, it } from 'vitest';
import { liveSeasons } from './live-games';
import { marathonHtml } from './marathons-live';
import { dayHtml, gameCardHtml } from './game-card';
import { eveningRows } from './evening';
import { marathons } from './marathons';

const sv = (v: string) => ({ stringValue: v });
const iv = (v: number) => ({ integerValue: String(v) });
const seat = (player: string, role: string, extra: Record<string, unknown> = {}) => ({ mapValue: { fields: { player: sv(player), role: sv(role), ...extra } } });
const roles = ['Мирний', 'Мирний', 'Мафія', 'Мирний', 'Дон', 'Мирний', 'Шериф', 'Мафія', 'Мирний', 'Мирний'];
const doc = (n: number, label: string | null, result: string, extra: Record<string, unknown> = {}) => ({ document: { fields: {
  season: iv(33), date: sv('2026-12-19'), table: iv(1), gameNumber: iv(n), result: sv(result), firstKilled: iv(1),
  supportFive: { arrayValue: { values: [iv(-3), iv(-5), iv(-8)] } },
  ...(label ? { label: sv(label) } : {}),
  seats: { arrayValue: { values: roles.map((r, i) => seat(i === 0 ? 'Alpha' : `P${i}`, r, i === 1 ? { additional: { doubleValue: 0.5 }, penalty: { doubleValue: -0.3 } } : {})) } },
  ...extra } } });

describe('liveSeasons', () => {
  const data = liveSeasons([doc(1, 'Марафон · гра 1', 'city'), doc(2, null, 'city'), {}], { slugOf: { alpha: 'alpha', p1: 'p1' }, autoLabel: 'ОП' });
  const [m] = marathons(data);

  it('keeps labelled games and counts site players only', () => {
    expect(m.games).toBe(1);
    expect(m.standings.map((r) => r.key)).toEqual(['alpha', 'p1']);
  });

  it('sums win, Доп, ОП for the first killed and penalties', () => {
    const a = m.standings.find((r) => r.key === 'alpha')!;
    expect(a.bm).toBe(0.9); // three black guesses
    expect(a.total).toBe(1.9);
    const p1 = m.standings.find((r) => r.key === 'p1')!;
    expect(p1.total).toBe(1.2);
    expect(p1.minus).toBe(-0.3);
  });

  it('renders escaped names', () => {
    expect(marathonHtml(m, (_, n) => n, '/g/')).toContain('data-ev="marathon-2026-12-19"');
  });

  it('numbers games per table and day like the export', () => {
    expect(data[0].days[0].games.map((g) => g.id)).toEqual(['g-2026-12-19-1-1', 'g-2026-12-19-1-2']);
  });

  it('sums the evening per player, unlabelled games too', () => {
    const rows = eveningRows(data[0].days[0].games);
    expect(rows[0]).toMatchObject({ key: 'alpha', games: 2, wins: 2, total: 3.8 });
    expect(rows.find((r) => r.key === 'P2')).toMatchObject({ slug: undefined, games: 2, wins: 0 });
  });

  it('escapes names in the card', () => {
    const g = structuredClone(data[0].days[0].games[0]);
    g.seats[3].player = '<b>x</b>';
    g.host = '"><i>';
    const html = gameCardHtml(g, 'ОП', (slug, name) => name);
    expect(html).not.toContain('<b>x');
    expect(html).not.toContain('"><i>');
    expect(dayHtml({ date: '2026-12-19', games: [g] }, 'ОП', (s) => s, true)).toContain('Наживо');
  });
});
