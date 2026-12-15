import { describe, expect, it } from 'vitest';
import type { DayView, PaymentRecord } from '../payments/payments';
import { buildCash, cashConfigFromDoc, readEntry, entryFromDoc, EMPTY_CASH, monthTotals, months, type CashConfig, type CashEntry } from './cash';

const FROM = '2026-12-01';
const dayv = (date: string, cash: number, card: number, o: { saved?: boolean; rows?: number } = {}) => ({
  date, saved: o.saved ?? true, rows: Array(o.rows ?? 5).fill({}),
  totals: { due: 0, income: cash + card, cash, card, subscription: 0, free: 0, unpaid: 0 },
}) as unknown as DayView;
let n = 0;
const ent = (date: string, kind: CashEntry['kind'], amount: number, method: CashEntry['method'], category = 'Інші', note = ''): CashEntry =>
  ({ id: `e${++n}`, date, kind, amount, method, category, note, byEmail: 'fin@x' });
const rec = (id: string, date: string, amount: number, method?: 'cash' | 'card'): PaymentRecord =>
  ({ id, player: 'Скай', amount, date, note: '', byEmail: 'fin@x', ...(method ? { method } : {}) });
const conf = (cash: number, card: number, accounts: CashConfig['accounts'] = []): CashConfig => ({ opening: { cash, card }, accounts });
const build = (o: Partial<Parameters<typeof buildCash>[0]>) =>
  buildCash({ fromDate: FROM, config: conf(0, 0), entries: [], days: [], records: [], ...o });

const first = () => build({
  config: conf(1000, 500),
  days: [dayv('2026-12-05', 300, 450), dayv('2026-11-30', 999, 999)],
  entries: [ent('2026-12-05', 'expense', 800, 'cash', 'Оренда'), ent('2026-12-06', 'income', 1000, 'card', 'Корпоративи'),
    ent('2026-11-30', 'income', 5000, 'cash')],
  records: [rec('r1', '2026-12-07', 200, 'card')],
});

describe('buildCash', () => {
  it('empty fromDate gives opening only and no rows', () => {
    const v = build({ fromDate: '', config: conf(100, 50), days: [dayv('2026-12-05', 300, 450)], entries: [ent('2026-12-05', 'income', 5, 'cash')] });
    expect(v.balance).toEqual({ cash: 100, card: 50, total: 150 });
    expect(v.rows).toEqual([]);
  });
  it('evenings, entries and repayments add up', () => {
    const v = first();
    expect(v.balance).toEqual({ cash: 500, card: 2150, total: 2650 });
    expect(v.rows).toHaveLength(5);
    expect(v.rows[0]).toMatchObject({ id: 'rec-r1', date: '2026-12-07', auto: 'repayment', category: 'Погашення боргу', note: 'Скай', ref: 'Скай', method: 'card', kind: 'income' });
    const ev = v.rows.filter((r) => r.auto === 'evening');
    expect(ev.map((r) => r.id).sort()).toEqual(['ev-2026-12-05-card', 'ev-2026-12-05-cash']);
    expect(ev[0]).toMatchObject({ category: 'Ігрові вечори', note: '5 гравців', ref: '2026-12-05', kind: 'income' });
    // on 12-05 the manual expense comes before the auto rows
    expect(v.rows.filter((r) => r.date === '2026-12-05')[0].auto).toBe(null);
  });
  it('transfer moves money between methods', () => {
    const v = build({ config: conf(1000, 0), entries: [ent('2026-12-02', 'transfer', 500, 'cash', 'Переміщення')] });
    expect(v.balance).toEqual({ cash: 500, card: 500, total: 1000 });
    const w = build({ config: conf(0, 1000), entries: [ent('2026-12-02', 'transfer', 300, 'card', 'Переміщення')] });
    expect(w.balance).toEqual({ cash: 300, card: 700, total: 1000 });
    expect(monthTotals(v.rows, '2026-12')).toEqual({ income: { cash: 0, card: 0 }, expense: { cash: 0, card: 0 } });
  });
  it('unsaved evening adds nothing and is counted', () => {
    const v = build({ days: [dayv('2026-12-03', 0, 0, { saved: false }), dayv('2026-11-20', 0, 0, { saved: false })] });
    expect(v.unsavedEvenings).toBe(1);
    expect(v.rows).toEqual([]);
    expect(v.balance.total).toBe(0);
  });
  it('record without method is listed, not counted', () => {
    const r = rec('r2', '2026-12-03', 300);
    const v = build({ config: conf(10, 10), records: [r, rec('r3', '2026-11-03', 300)] });
    expect(v.noMethod).toEqual([r]);
    expect(v.balance).toEqual({ cash: 10, card: 10, total: 20 });
    expect(v.rows).toEqual([]);
  });
  it('check compares card with card accounts', () => {
    const v = build({
      config: conf(1000, 500, [{ name: 'Монобанк', amount: 2000, inCard: true }, { name: 'ФОП', amount: 150, inCard: true },
        { name: 'Банка «На щось»', amount: 13645, inCard: false }]),
      days: [dayv('2026-12-05', 300, 450)], entries: [ent('2026-12-06', 'income', 1000, 'card')], records: [rec('r1', '2026-12-07', 200, 'card')],
    });
    expect(v.balance.card).toBe(2150);
    expect(v.accounts).toEqual({ inCard: 2150, check: 0, outside: 13645 });
  });
  it('rounds to cents', () => {
    const v = build({ config: conf(0, 0.1), days: [dayv('2026-12-05', 0, 149.25)], entries: [ent('2026-12-06', 'income', 0.2, 'card')] });
    expect(v.balance.card).toBe(149.55);
    expect(v.balance.total).toBe(149.55);
  });
});

describe('monthTotals and months', () => {
  it('monthTotals sums income and expense per method', () => {
    expect(monthTotals(first().rows, '2026-12')).toEqual({ income: { cash: 300, card: 1650 }, expense: { cash: 800, card: 0 } });
    expect(monthTotals(first().rows, '2026-11')).toEqual({ income: { cash: 0, card: 0 }, expense: { cash: 0, card: 0 } });
  });
  it('months lists distinct months newest first, with today\'s', () => {
    expect(months(first().rows, '2026-12-15')).toEqual(['2026-12']);
    expect(months([], '2026-12-15')).toEqual(['2026-12']);
    const v = build({ entries: [ent('2027-01-02', 'income', 1, 'cash')] });
    expect(months(v.rows, '2026-12-15')).toEqual(['2027-01', '2026-12']);
  });
});

describe('parsing', () => {
  it('cashConfigFromDoc', () => {
    expect(cashConfigFromDoc(undefined)).toEqual(EMPTY_CASH);
    expect(EMPTY_CASH).toEqual({ opening: { cash: 0, card: 0 }, accounts: [] });
    expect(cashConfigFromDoc({ opening: { cash: 'x', card: 5 } })).toEqual({ opening: { cash: 0, card: 5 }, accounts: [] });
    expect(cashConfigFromDoc({ opening: { cash: 1, card: 2 }, accounts: [{ name: 1 }, { name: 'Моно', amount: 3, inCard: true }, { name: 'Банка', amount: 'x' }] }))
      .toEqual({ opening: { cash: 1, card: 2 }, accounts: [{ name: 'Моно', amount: 3, inCard: true }, { name: 'Банка', amount: 0, inCard: false }] });
  });
  it('entryFromDoc', () => {
    const d = { date: '2026-12-05', kind: 'expense', amount: 8000, method: 'cash', category: 'Оренда', note: 'грудень', createdByEmail: 'fin@x', updatedAt: 1 };
    expect(entryFromDoc('E', d)).toEqual({ id: 'E', date: '2026-12-05', kind: 'expense', amount: 8000, method: 'cash', category: 'Оренда', note: 'грудень', byEmail: 'fin@x' });
    expect(entryFromDoc('E', { ...d, method: 'btc' })).toBe(null);
    expect(entryFromDoc('E', { ...d, kind: 'gift' })).toBe(null);
    expect(entryFromDoc('E', { ...d, amount: '5' })).toBe(null);
  });
});

describe('readEntry', () => {
  const ok = { kind: 'expense', date: '2026-12-05', amount: '8000', method: 'cash', category: 'Оренда', note: ' грудень ' };
  it('accepts a valid entry, trims and rounds', () => {
    expect(readEntry({ ...ok, amount: '10.005' }, FROM)).toEqual({ kind: 'expense', date: '2026-12-05', amount: 10.01, method: 'cash', category: 'Оренда', note: 'грудень' });
    expect(readEntry({ ...ok, kind: 'transfer', category: '' }, FROM)).toMatchObject({ category: 'Переміщення' });
  });
  it('refuses a date before the start date, or any entry while it is not set', () => {
    expect(readEntry({ ...ok, date: '2026-11-30' }, FROM)).toMatch(/01\.12\.2026/);
    expect(typeof readEntry(ok, '')).toBe('string');
    expect(readEntry({ ...ok, date: FROM }, FROM)).not.toBeTypeOf('string');
  });
  it('refuses bad amounts, methods and categories', () => {
    for (const bad of [{ amount: '0' }, { amount: '1000001' }, { amount: 'x' }, { method: '' }, { category: '' }, { date: '' }, { note: 'x'.repeat(201) }])
      expect(readEntry({ ...ok, ...bad }, FROM)).toBeTypeOf('string');
  });
});

describe('buildCash: subscription sales', () => {
  const sub = (id: string, bought: string, price: number, method: 'cash' | 'card') => ({
    id, player: 'Скай', type: 'Стандарт', bought, price, evenings: 17, days: 30, method, receiver: 'Луна', freeze: '', before: 0, note: '',
  });
  it('a sale is income on the bought date by its method; free ones and ones before the start are not', () => {
    const v = build({ config: conf(100, 0), subs: [sub('A', '2026-12-03', 1850, 'card'), sub('B', '2026-12-04', 0, 'cash'), sub('C', '2026-11-20', 2000, 'cash')] });
    expect(v.balance).toEqual({ cash: 100, card: 1850, total: 1950 });
    expect(v.rows).toEqual([{ id: 'sub-A', date: '2026-12-03', kind: 'income', amount: 1850, method: 'card', category: 'Абонементи',
      note: 'Скай · Стандарт', auto: 'subscription', ref: 'Скай' }]);
  });
});

describe('buildCash: manual «Абонементи»', () => {
  it('counts manual entries in that category from the start date', () => {
    expect(build({ entries: [ent('2026-12-05', 'income', 150, 'cash', 'Абонементи'), ent('2026-11-05', 'income', 150, 'cash', 'Абонементи'),
      ent('2026-12-05', 'income', 150, 'cash', 'Корпоративи')] }).manualSubs).toBe(1);
  });
});
