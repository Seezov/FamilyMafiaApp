import { describe, expect, it } from 'vitest';
import type { PnlRow, PnlView } from './pnl';
import { pnlNote, pnlTable } from './pnl-render';

const r = (name: string, byMonth: Record<string, number>): PnlRow =>
  ({ name, byMonth, total: Object.values(byMonth).reduce((s, v) => s + v, 0) });
const view = (o: Partial<PnlView> = {}): PnlView => ({
  months: ['2027-01', '2026-12'],
  income: [r('Ігрові вечори', { '2026-12': 750 }), r('<b>x</b>', { '2027-01': 5 })],
  expense: [r('Оренда', { '2026-12': 8000 })],
  incomeTotal: r('Доходи', { '2026-12': 750, '2027-01': 5 }), expenseTotal: r('Витрати', { '2026-12': 8000 }),
  result: r('Фінансовий результат', { '2026-12': -7250, '2027-01': 5 }),
  freePlayers: r('Гравці', { '2026-12': 150 }), freeOrganizers: r('Організатори', { '2026-12': 200 }),
  orgPayRef: r('Оплата оргу (розрахунок)', { '2026-12': 120 }), unsavedEvenings: 0, ...o,
});

describe('pnlTable', () => {
  const html = pnlTable(view());
  it('header: category, months newest first, total', () => {
    const head = html.match(/<thead>[\s\S]*?<\/thead>/)![0];
    expect(head.indexOf('Стаття')).toBeLessThan(head.indexOf('Січень 2027'));
    expect(head.indexOf('Січень 2027')).toBeLessThan(head.indexOf('Грудень 2026'));
    expect(head.indexOf('Грудень 2026')).toBeLessThan(head.indexOf('Разом'));
  });
  it('sections, negative result, reference row, dashes for zero', () => {
    for (const s of ['Доходи', 'Витрати', 'Фінансовий результат', 'Недоотриманий дохід', 'Гравці', 'Організатори']) expect(html).toContain(s);
    expect(html).toMatch(/<tr class="[^"]*ref[^"]*"><td>Оплата оргу \(розрахунок\)/);
    const result = html.match(/<tr class="[^"]*result[^"]*">[\s\S]*?<\/tr>/)![0];
    expect(result).toMatch(/class="num neg">-7250/);
    const rent = html.match(/<tr><td>Оренда<\/td>[\s\S]*?<\/tr>/)![0];
    expect(rent).toMatch(/<td class="num muted">–<\/td><td class="num">8000<\/td>/);
  });
  it('escapes names', () => {
    expect(html).not.toContain('<b>x</b>');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});

describe('pnlNote', () => {
  it('asks for a start date, counts unsaved evenings', () => {
    expect(pnlNote(view({ months: [] }), '')).toContain('Задай дату початку на сторінці Вечори');
    expect(pnlNote(view({ unsavedEvenings: 2 }), '2026-12-01')).toContain('Не збережено вечорів: 2');
    expect(pnlNote(view(), '2026-12-01')).not.toContain('Не збережено');
  });
});
