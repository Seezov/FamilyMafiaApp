import { describe, expect, it } from 'vitest';
import type { CashRow, CashView } from './cash';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './categories';
import { balanceBox, cashSettings, entryForm, journal, noMethodList } from './render';

const view = (o: Partial<CashView> = {}): CashView => ({
  fromDate: '2026-12-01', balance: { cash: 27550, card: 6413.66, total: 33963.66 },
  accounts: { inCard: 6413.66, check: 0, outside: 13645 }, rows: [], unsavedEvenings: 0, noMethod: [], manualSubs: 0, ...o,
});
const row = (o: Partial<CashRow>): CashRow => ({
  id: 'e1', date: '2026-12-05', kind: 'expense', amount: 8000, method: 'cash', category: 'Оренда', note: '', auto: null, ref: '', ...o,
});
const options = (html: string) => [...html.matchAll(/<option value="([^"]*)"/g)].map((m) => m[1].replaceAll('&quot;', '"'));

describe('balanceBox', () => {
  it('shows cash, card and total', () => {
    const html = balanceBox(view());
    expect(html).toMatch(/Готівка[\s\S]*27 ?550/);
    expect(html).toMatch(/Карта[\s\S]*6 ?413\.66/);
    expect(html).toMatch(/Разом[\s\S]*33 ?963\.66/);
  });
  it('check: ok at 0, bad with the difference otherwise', () => {
    expect(balanceBox(view())).toContain('class="cash-check ok"');
    const bad = balanceBox(view({ accounts: { inCard: 6000, check: 413.66, outside: 0 } }));
    expect(bad).toContain('class="cash-check bad"');
    expect(bad).toContain('413.66');
  });
  it('counts unsaved evenings and asks for a start date', () => {
    expect(balanceBox(view({ unsavedEvenings: 2 }))).toContain('Не збережено вечорів: 2');
    expect(balanceBox(view({ unsavedEvenings: 0 }))).not.toContain('Не збережено');
    expect(balanceBox(view({ fromDate: '' }))).toContain('Задай дату початку на сторінці Вечори');
  });
});

describe('journal', () => {
  const rows = [
    row({ id: 'e1', note: '<script>x</script>' }),
    row({ id: 'ev-2026-12-05-cash', kind: 'income', amount: 300, category: 'Ігрові вечори', auto: 'evening', ref: '2026-12-05' }),
    row({ id: 't1', date: '2026-12-04', kind: 'transfer', amount: 500, category: 'Переміщення' }),
    row({ id: 'i1', date: '2026-12-03', kind: 'income', amount: 1000, method: 'card', category: 'Корпоративи' }),
    row({ id: 'old', date: '2026-11-30', kind: 'income', amount: 7, category: 'Суборенда' }),
  ];
  const html = journal(rows, { month: '2026-12', months: ['2026-12', '2026-11'], editing: null });
  const trs = html.split('<tbody>')[1].split('</tbody>')[0].split(/(?=<tr)/).filter((t) => t.startsWith('<tr'));
  it('shows only the chosen month', () => {
    expect(trs).toHaveLength(4);
    expect(html).not.toContain('Суборенда');
    expect(options(html)).toEqual(['2026-12', '2026-11']);
  });
  it('auto rows are marked and not editable; manual rows are', () => {
    const auto = trs.find((t) => t.includes('Ігрові вечори'))!;
    expect(auto).toMatch(/<tr class="auto[ "]/);
    expect(auto).toContain('авто');
    expect(auto).not.toContain('data-act="edit"');
    expect(auto).not.toContain('data-act="del"');
    const manual = trs.find((t) => t.includes('Оренда'))!;
    expect(manual).toContain('data-act="edit" data-id="e1"');
    expect(manual).toContain('data-act="del" data-id="e1"');
  });
  it('signs and transfer direction', () => {
    expect(trs.find((t) => t.includes('Оренда'))).toMatch(/−8 ?000/);
    expect(trs.find((t) => t.includes('Корпоративи'))).toMatch(/\+1 ?000/);
    expect(trs.find((t) => t.includes('Переміщення'))).toContain('Готівка → Карта');
  });
  it('footer shows month totals; notes are escaped', () => {
    const foot = html.split('<tfoot>')[1];
    expect(foot).toMatch(/300/);
    expect(foot).toMatch(/1 ?000/);
    expect(foot).toMatch(/8 ?000/);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('entryForm', () => {
  it('expense and income categories', () => {
    const ex = entryForm({ kind: 'expense', today: '2026-12-15' });
    expect(ex).toMatch(/<form class="cash-entry" data-kind="expense"/);
    expect(options(ex.match(/<select name="category"[\s\S]*?<\/select>/)![0])).toEqual([...EXPENSE_CATEGORIES]);
    const inc = entryForm({ kind: 'income', today: '2026-12-15' });
    expect(options(inc.match(/<select name="category"[\s\S]*?<\/select>/)![0])).toEqual([...INCOME_CATEGORIES]);
  });
  it('transfer: no category, method is «Звідки»', () => {
    const t = entryForm({ kind: 'transfer', today: '2026-12-15' });
    expect(t).not.toContain('name="category"');
    expect(t).toContain('Звідки');
  });
  it('field limits and defaults', () => {
    const f = entryForm({ kind: 'expense', today: '2026-12-15' });
    expect(f).toMatch(/name="amount"[^>]*min="0.01"[^>]*step="0.01"/);
    expect(f).toMatch(/name="note"[^>]*maxlength="200"/);
    expect(f).toMatch(/name="date"[^>]*value="2026-12-15"/);
  });
  it('editing fills the entry and carries its id', () => {
    const f = entryForm({ kind: 'expense', today: '2026-12-15',
      entry: { id: 'E7', date: '2026-12-05', kind: 'expense', amount: 8000, method: 'card', category: 'Вода', note: '"н"', byEmail: '' } });
    expect(f).toContain('data-id="E7"');
    expect(f).toMatch(/name="date"[^>]*value="2026-12-05"/);
    expect(f).toMatch(/<option value="Вода" selected>/);
    expect(f).toMatch(/value="card"[^>]*checked/);
    expect(f).toContain('&quot;н&quot;');
  });
});

describe('cashSettings and noMethodList', () => {
  it('opening inputs, one row per account and an empty one', () => {
    const html = cashSettings({ opening: { cash: 100, card: 50.5 }, accounts: [{ name: 'Моно', amount: 10, inCard: true }, { name: 'Банка', amount: 5, inCard: false }] }, '2026-12-01');
    expect(html).toMatch(/name="openCash"[^>]*value="100"/);
    expect(html).toMatch(/name="openCard"[^>]*value="50.5"/);
    const rows = html.match(/<tr class="cash-acc">[\s\S]*?<\/tr>/g)!;
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatch(/name="accName"[^>]*value="Моно"/);
    expect(rows[0]).toMatch(/name="accIn"[^>]*checked/);
    expect(rows[1]).not.toContain('checked');
    expect(rows[2]).toMatch(/name="accName"[^>]*value=""/);
    expect(html).toContain('01.12.2026');
  });
  it('lists repayments without a method with cash / card buttons', () => {
    const html = noMethodList([{ id: 'r1', player: '<b>A</b>', amount: 300, date: '2026-12-03', note: '', byEmail: '' }]);
    expect(html).toContain('&lt;b&gt;A&lt;/b&gt;');
    expect(html).toContain('data-act="set-method" data-id="r1" data-method="cash"');
    expect(html).toContain('data-act="set-method" data-id="r1" data-method="card"');
    expect(noMethodList([])).toBe('');
  });
});

describe('stage 3: manual «Абонементи»', () => {
  it('editing an old entry keeps its category', () => {
    const html = entryForm({ kind: 'income', today: '2026-12-15',
      entry: { id: 'e1', date: '2026-12-10', kind: 'income', amount: 150, method: 'cash', category: 'Абонементи', note: '', byEmail: '' } });
    expect(html).toMatch(/<option value="Абонементи" selected>/);
  });
  it('warns that sales now come in by themselves', () => {
    expect(balanceBox(view({ manualSubs: 2 }))).toContain('Ручних записів «Абонементи»: 2');
    expect(balanceBox(view())).not.toContain('Ручних записів');
  });
});
